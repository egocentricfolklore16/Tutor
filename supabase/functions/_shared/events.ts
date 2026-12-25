// Server-sent events, used by the tutor functions and by the app's src/lib/aiTutor.js. No Deno APIs.

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

export type SendEvent = (event: Record<string, unknown>) => void;

/** Reads each `data: {...}` line as it arrives. Throws if the connection breaks. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const data = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (data && data !== "[DONE]") yield JSON.parse(data);
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** Sends events while `run` works. If the student closes the page, `run` still finishes, so nothing is left half saved. */
export function eventStream(run: (send: SendEvent) => Promise<void>, headers: Record<string, string>): Response {
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      const work = run((event) => {
        if (open) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      })
        .catch((err) => console.error("stream failed:", String(err)))
        .finally(() => {
          if (open) controller.close();
          open = false;
        });
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime?.waitUntil(work);
    },
    cancel() {
      open = false;
    },
  });
  return new Response(body, { headers: { ...headers, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
}
