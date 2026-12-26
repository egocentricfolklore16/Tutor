// Asks the live tutor every question in questions.js and says which replies need a look. How to use: README.md.
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";
import { problemsWith, questions } from "./questions.js";

const env = { ...process.env };
try {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const [, name, value] = line.match(/^(\w+)=["']?(.*?)["']?$/) ?? [];
    if (name) env[name] ??= value;
  }
} catch {
  // The settings can also come from the terminal.
}
const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key, TUTOR_CHECK_EMAIL: email, TUTOR_CHECK_PASSWORD: password } = env;
if (!url || !key || !email || !password) {
  console.error("Set TUTOR_CHECK_EMAIL and TUTOR_CHECK_PASSWORD to a test account. See scripts/tutor-check/README.md.");
  process.exit(1);
}

const area = process.argv[2]?.toLowerCase();
const chosen = questions.filter((question) => !area || question.area.toLowerCase() === area);
const wait = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await supabase.auth.signInWithPassword({ email, password });
if (error) {
  console.error("Couldn't sign in:", error.message);
  process.exit(1);
}

async function ask(message) {
  // The app allows 30 messages in 10 minutes, so a full run has to wait on the way.
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const response = await fetch(`${url}/functions/v1/ai-tutor-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ student_message: message, conversation_history: [], client_state: { can_confirm: true } }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.ok) return body.reply;
    if (![429, 503].includes(response.status)) throw new Error(body.error || `status ${response.status}`);
    const seconds = Number(response.headers.get("retry-after")) || 60;
    if (seconds > 600) throw new Error(body.error);
    console.log(`  waiting ${seconds} s: ${body.error}`);
    await wait(seconds);
  }
  throw new Error("still busy after 15 tries");
}

const results = [];
for (const [index, question] of chosen.entries()) {
  let reply = "";
  let problems;
  try {
    reply = await ask(question.ask);
    problems = problemsWith(question, reply);
  } catch (failure) {
    problems = [`no reply: ${failure.message}`];
  }
  results.push({ area: question.area, ask: question.ask, reply, problems });
  console.log(`${problems.length ? "LOOK" : "ok  "} ${index + 1}/${chosen.length} ${question.area}: ${question.ask}${problems.length ? `\n     ${problems.join("; ")}` : ""}`);
}

writeFileSync("tutor-check-results.json", JSON.stringify(results, null, 2));
const flagged = results.filter(({ problems }) => problems.length).length;
console.log(`\n${results.length - flagged} of ${results.length} passed. Read the replies in tutor-check-results.json.`);
process.exitCode = flagged ? 1 : 0;
