// Groq calls with timeouts, model fallback and rate-limit handling. No Deno APIs, so it can be unit-tested.

import { readEvents } from "./events.ts";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const REQUEST_TIMEOUT_MS = 45_000;
const MAX_WAIT_MS = 15_000;
const MAX_ROUNDS = 3;
const MIN_TRIMMED_CHARS = 600;

export class GroqError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(`Groq API error ${status}: ${detail}`);
    this.name = "GroqError";
    this.status = status;
  }
}

export interface GroqOptions {
  apiKey: string;
  /** Tried in order. */
  models: string[];
  /** How many times to go through the models. 1 means never wait for the rate limit. */
  maxRounds?: number;
  /** Streams the reply: called with each new piece of text, or null when the text so far must be thrown away. */
  onText?: (text: string | null) => void;
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/** How long Groq asks us to wait: "7.29s", "52.5ms" or "1m3.2s". */
export function retryDelayMs(errorText: string): number {
  const m = errorText.match(/try again in (?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i);
  if (!m || (!m[1] && !m[2])) return 5000;
  const minutes = m[1] ? Number(m[1]) * 60_000 : 0;
  const rest = m[2] ? Number(m[2]) * (m[3].toLowerCase() === "ms" ? 1 : 1000) : 0;
  return Math.ceil(minutes + rest) + 250;
}

/** Halves the longest history or tool message. Returns null when nothing is left to trim. */
export function trimLongestMessage(messages: any[]): any[] | null {
  let longest = -1;
  messages.forEach((m, i) => {
    const isTrimmable = m.role !== "system" && i !== lastUserIndex(messages) && typeof m.content === "string";
    if (isTrimmable && m.content.length > MIN_TRIMMED_CHARS && (longest === -1 || m.content.length > messages[longest].content.length)) longest = i;
  });
  if (longest === -1) return null;
  const target = messages[longest];
  const kept = target.content.slice(0, Math.floor(target.content.length / 2));
  return messages.map((m, i) => (i === longest ? { ...target, content: `${kept} …[truncated]` } : m));
}

function lastUserIndex(messages: any[]): number {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return i;
  return -1;
}

/** Puts a streamed reply back together in the shape of an ordinary one, passing its text on as it arrives. */
async function readCompletion(body: ReadableStream<Uint8Array>, onText: (text: string) => void) {
  const message: any = { role: "assistant", content: "" };
  const calls: any[] = [];
  let usage: any;
  let finish: string | null = null;
  for await (const chunk of readEvents(body)) {
    const error = chunk.error ?? chunk.x_groq?.error;
    if (error) throw new Error(typeof error === "string" ? error : String(error.message ?? "stream error"));
    usage = chunk.usage ?? chunk.x_groq?.usage ?? usage;
    const choice = chunk.choices?.[0];
    finish = choice?.finish_reason ?? finish;
    const delta = choice?.delta ?? {};
    if (delta.reasoning) message.reasoning = (message.reasoning ?? "") + delta.reasoning;
    for (const part of delta.tool_calls ?? []) {
      const call = (calls[part.index ?? 0] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
      if (part.id) call.id = part.id;
      call.function.name += part.function?.name ?? "";
      call.function.arguments += part.function?.arguments ?? "";
    }
    if (delta.content) {
      message.content += delta.content;
      onText(delta.content);
    }
  }
  if (!finish) throw new Error("the reply stopped early");
  if (calls.length) message.tool_calls = calls.filter(Boolean);
  return { choices: [{ message, finish_reason: finish }], usage };
}

export async function completeWithFallback(payload: Record<string, unknown>, options: GroqOptions): Promise<any> {
  const { apiKey, maxRounds = MAX_ROUNDS, onText, fetchFn = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = options;
  const models = [...new Set(options.models.filter(Boolean))];
  let body: any = onText ? { ...payload, stream: true, stream_options: { include_usage: true } } : payload;
  let lastError = new GroqError(500, "no model configured");

  for (let round = 0; round < maxRounds; round++) {
    let shortestWait = Infinity;
    let tooLarge = false;

    for (const model of models) {
      const reasoning = model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {};
      let res: Response;
      let text: string;
      try {
        res = await fetchFn(GROQ_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ ...body, ...reasoning, model }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (onText && res.ok && res.body) return { ...(await readCompletion(res.body, onText)), model };
        text = await res.text();
      } catch (err) {
        onText?.(null);
        const timedOut = (err as Error)?.name === "TimeoutError";
        lastError = new GroqError(timedOut ? 504 : 502, String(err));
        // A second full timeout would keep the student waiting too long.
        if (timedOut) throw lastError;
        shortestWait = Math.min(shortestWait, 1000);
        continue;
      }

      if (res.ok) return { ...JSON.parse(text), model };

      lastError = new GroqError(res.status, text.slice(0, 500));
      console.error(`Groq ${res.status} from ${model}:`, text.slice(0, 300));
      if (res.status === 401 || res.status === 403) throw lastError;
      if (res.status === 413) tooLarge = true;
      else if (res.status === 429) shortestWait = Math.min(shortestWait, retryDelayMs(text));
      else shortestWait = Math.min(shortestWait, 1000);
    }

    if (round === maxRounds - 1) break;
    if (tooLarge) {
      const trimmed = Array.isArray(body.messages) ? trimLongestMessage(body.messages) : null;
      if (trimmed) {
        body = { ...body, messages: trimmed };
        continue;
      }
    }
    if (shortestWait > MAX_WAIT_MS) break;
    await sleep(shortestWait);
  }
  throw lastError;
}
