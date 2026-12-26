import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collectAccount, deleteAccount, lastSignInAt, listFiles, RECENT_SIGN_IN_MS, signedInRecently, STUDENT_TABLES,
} from "../supabase/functions/_shared/account-data.js";
import { belongsToAccount } from "../src/lib/accountData.js";
import { makeZip } from "../src/lib/zip.js";

const ME = "aaaaaaaa-0000-4000-8000-000000000000";
const BEA = "bbbbbbbb-0000-4000-8000-000000000000";
const CY = "cccccccc-0000-4000-8000-000000000000";

/** Just enough of the Supabase client to run against plain objects. */
function fakeServer({ tables = {}, files = {}, failOn } = {}) {
  const log = [];
  const from = (table) => {
    const tests = [];
    let work = (rows) => rows;
    let range = [0, Infinity];
    let action = "select";
    const rowsOf = () => (tables[table] ??= []);
    const query = {
      select: () => query,
      order: () => query,
      limit: (count) => { range = [0, count - 1]; return query; },
      range: (first, last) => { range = [first, last]; return query; },
      eq: (column, value) => { tests.push((row) => row[column] === value); return query; },
      neq: (column, value) => { tests.push((row) => row[column] !== value); return query; },
      or: (list) => {
        const options = list.split(",").map((part) => part.split(".eq."));
        tests.push((row) => options.some(([column, value]) => row[column] === value));
        return query;
      },
      update: (values) => { action = "update"; work = (rows) => rows.forEach((row) => Object.assign(row, values)); return query; },
      delete: () => { action = "delete"; work = (rows) => { tables[table] = rowsOf().filter((row) => !rows.includes(row)); }; return query; },
      then: (resolve) => {
        if (failOn === `${action} ${table}`) return resolve({ data: null, error: new Error(`${table} failed`) });
        if (action !== "select") log.push(`${action} ${table}`);
        const found = rowsOf().filter((row) => tests.every((matches) => matches(row))).slice(range[0], range[1] + 1);
        return resolve({ data: work(found) ?? null, error: null });
      },
    };
    return query;
  };
  const storage = {
    from: (bucket) => ({
      list: async (folder, { limit, offset }) => {
        const names = new Map();
        for (const path of files[bucket] ?? []) {
          if (!path.startsWith(`${folder}/`)) continue;
          const [name, ...rest] = path.slice(folder.length + 1).split("/");
          names.set(name, { name, id: rest.length ? null : "file" });
        }
        return { data: [...names.values()].slice(offset, offset + limit), error: null };
      },
      remove: async (paths) => {
        log.push(`remove ${bucket}`);
        if (failOn !== `remove ${bucket}`) files[bucket] = files[bucket].filter((path) => !paths.includes(path));
        return { data: [], error: null };
      },
    }),
  };
  const auth = { admin: { deleteUser: async (id) => { log.push(`deleteUser ${id}`); return { error: null }; } } };
  return { from, storage, auth, tables, files, log };
}

const token = (amr) => `x.${Buffer.from(JSON.stringify({ sub: ME, amr })).toString("base64url")}.y`;

test("the copy has every row that is the student's and nobody else's, without secrets", async () => {
  const notes = Array.from({ length: 2300 }, (_, id) => ({ id, user_id: ME }));
  const server = fakeServer({
    tables: {
      session_notes: [...notes, { id: "other", user_id: BEA }],
      friendships: [{ id: 1, requester_id: BEA, addressee_id: ME }, { id: 2, requester_id: BEA, addressee_id: CY }],
      push_subscriptions: [{ id: 1, user_id: ME, endpoint: "secret", p256dh: "secret", auth: "secret", user_agent: "Phone" }],
      feedback: [{ id: 1, user_id: ME, message: "Hi", admin_notes: "staff only" }],
    },
  });
  const { account, data } = await collectAccount(server, { id: ME, email: "me@example.com" });
  assert.equal(account.email, "me@example.com");
  assert.equal(data.session_notes.length, 2300);
  assert.deepEqual(data.friendships.map(({ id }) => id), [1]);
  assert.deepEqual(data.push_subscriptions, [{ id: 1, user_id: ME, user_agent: "Phone" }]);
  assert.deepEqual(data.feedback, [{ id: 1, user_id: ME, message: "Hi" }]);
  assert.deepEqual(Object.keys(data).sort(), Object.keys(STUDENT_TABLES).sort());
});

test("a copy with a table missing is an error, not a smaller copy", async () => {
  await assert.rejects(collectAccount(fakeServer({ failOn: "select messages" }), { id: ME }), /messages failed/);
});

test("groups go to an admin, or else to the member who joined first", async () => {
  const server = fakeServer({
    tables: {
      study_groups: [
        { id: "g1", owner_id: ME, created_by: ME }, { id: "g2", owner_id: ME, created_by: ME },
        { id: "g3", owner_id: ME, created_by: ME }, { id: "g4", owner_id: BEA, created_by: ME },
      ],
      study_group_members: [
        { group_id: "g1", user_id: ME, role: "owner", status: "approved" }, { group_id: "g1", user_id: BEA, role: "member", status: "approved" },
        { group_id: "g1", user_id: CY, role: "admin", status: "approved" }, { group_id: "g2", user_id: BEA, role: "member", status: "approved" },
        { group_id: "g2", user_id: CY, role: "member", status: "approved" }, { group_id: "g3", user_id: CY, role: "member", status: "pending" },
      ],
      group_study_sessions: [{ id: 1, group_id: "g1", host_id: ME }],
    },
  });
  await deleteAccount(server, ME);
  const { study_groups: groups, study_group_members: members, group_study_sessions: sessions } = server.tables;
  assert.deepEqual(groups.map((group) => [group.owner_id, group.created_by]), [[CY, CY], [BEA, BEA], [ME, ME], [BEA, BEA]]);
  assert.equal(members.find((member) => member.group_id === "g1" && member.user_id === CY).role, "owner");
  assert.equal(members.find((member) => member.group_id === "g1" && member.user_id === ME).role, "admin");
  assert.equal(sessions[0].host_id, CY);
});

test("chats and rooms shared with others stay, and empty rooms go", async () => {
  const server = fakeServer({
    tables: {
      conversations: [{ id: "c1", created_by: ME }, { id: "c2", created_by: ME }],
      conversation_participants: [{ conversation_id: "c1", user_id: ME }, { conversation_id: "c1", user_id: BEA }, { conversation_id: "c2", user_id: ME }],
      study_rooms: [
        { id: "r1", host_id: ME, created_by: ME, status: "open" }, { id: "r2", host_id: ME, created_by: ME, status: "open" },
        { id: "r3", host_id: BEA, created_by: ME, status: "open" }, { id: "r4", host_id: ME, created_by: ME, status: "open" },
      ],
      study_room_members: [
        { room_id: "r1", user_id: BEA, left_at: "2026-12-01" }, { room_id: "r4", user_id: BEA, left_at: "2026-12-01" }, { room_id: "r4", user_id: CY, left_at: null },
      ],
    },
  });
  await deleteAccount(server, ME);
  assert.deepEqual(server.tables.conversations.map(({ created_by: by }) => by), [BEA, ME]);
  assert.deepEqual(server.tables.study_rooms.map(({ id, host_id: host, created_by: by, status }) => [id, host, by, status]), [
    ["r1", BEA, BEA, "closed"], ["r3", BEA, BEA, "open"], ["r4", CY, CY, "open"],
  ]);
});

test("personal rows and files go before the sign-in, and only the student's", async () => {
  const server = fakeServer({
    tables: {
      feedback: [{ id: 1, user_id: ME }, { id: 2, user_id: BEA }],
      ai_error_log: [{ id: 1, user_id: ME }],
      in_app_notifications: [{ id: 1, user_id: BEA, actor_id: ME }, { id: 2, user_id: BEA, actor_id: CY }],
    },
    files: { resources: [`${ME}/1/deep/a.pdf`, `${ME}/b.pdf`, `${BEA}/c.pdf`], "user-images": [`${ME}/me.jpg`] },
  });
  await deleteAccount(server, ME);
  assert.deepEqual(server.tables.feedback.map(({ id }) => id), [2]);
  assert.deepEqual(server.tables.ai_error_log, []);
  assert.deepEqual(server.tables.in_app_notifications.map(({ id }) => id), [2]);
  assert.deepEqual(server.files, { resources: [`${BEA}/c.pdf`], "user-images": [] });
  assert.equal(server.log.at(-1), `deleteUser ${ME}`);
});

test("the sign-in stays when an earlier step fails, so the student can try again", async () => {
  for (const failOn of ["select study_groups", "delete feedback", "remove resources"]) {
    const server = fakeServer({ failOn, files: { resources: [`${ME}/a.pdf`] } });
    await assert.rejects(deleteAccount(server, ME), undefined, failOn);
    assert.ok(!server.log.some((entry) => entry.startsWith("deleteUser")), failOn);
  }
});

test("files are listed past the first page", async () => {
  const resources = Array.from({ length: 1500 }, (_, index) => `${ME}/${index}.pdf`);
  assert.equal((await listFiles(fakeServer({ files: { resources } }).storage, "resources", ME)).length, 1500);
});

test("deleting needs a recent sign-in, and a renewed token doesn't count as one", () => {
  const now = Date.now();
  const seconds = (ago) => Math.floor((now - ago) / 1000);
  assert.ok(signedInRecently(token([{ method: "password", timestamp: seconds(60_000) }]), now));
  assert.ok(!signedInRecently(token([{ method: "password", timestamp: seconds(RECENT_SIGN_IN_MS + 5000) }]), now));
  assert.equal(lastSignInAt(token([{ timestamp: 5 }, { timestamp: 9 }])), 9000);
  for (const bad of ["", "a.b.c", token(undefined), token([])]) assert.ok(!signedInRecently(bad, now));
});

test("the function takes the student from the sign-in and checks before deleting", () => {
  const code = readFileSync(new URL("../supabase/functions/account-data/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(code, /body\??\.(user|id)/i);
  assert.ok(code.indexOf("signedInRecently(token)") < code.indexOf("deleteAccount(admin, user.id)"));
  assert.ok(code.indexOf("admin.auth.getUser(token)") < code.indexOf("signedInRecently(token)"));
});

test("clearing a device keeps another student's work and other sites' settings", () => {
  const mine = [`hyper-tutor-note-draft:${ME}`, `hyper-tutor-quiz-draft:${ME}:${CY}`, `hyper-tutor:onboarding:${ME}`, "hyper-tutor-feedback-draft",
    "hyper_tutor_planner_defaults", "hypertutor:library-view", `hyper-tutor-chat-draft:${CY}`];
  const kept = [`hyper-tutor-note-draft:${BEA}`, `hyper-tutor-quiz-draft:${BEA}:${CY}`, "sb-project-auth-token", "theme"];
  assert.deepEqual([...mine, ...kept].filter((key) => belongsToAccount(key, ME)), mine);
});

test("the ZIP opens in an ordinary unzip program and can't write outside its folder", async (t) => {
  const zip = makeZip([
    { name: "my-data.json", content: '{"note":"naïve ✓"}' },
    { name: "files/resources/Résumé.bin", content: new Uint8Array([0, 255, 10, 13]) },
    { name: "/../../evil.txt", content: "x" },
    { name: "empty.txt", content: "" },
  ]);
  const folder = mkdtempSync(join(tmpdir(), "hyper-tutor-zip-"));
  t.after(() => rmSync(folder, { recursive: true }));
  writeFileSync(join(folder, "copy.zip"), new Uint8Array(await zip.arrayBuffer()));
  const script = "import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n: z.read(n).hex() for n in z.namelist()}))";
  const found = JSON.parse(execFileSync("python3", ["-I", "-c", script, join(folder, "copy.zip")], { encoding: "utf8" }));
  assert.deepEqual(Object.keys(found), ["my-data.json", "files/resources/Résumé.bin", "_/_/evil.txt", "empty.txt"]);
  assert.equal(Buffer.from(found["my-data.json"], "hex").toString(), '{"note":"naïve ✓"}');
  assert.equal(found["files/resources/Résumé.bin"], "00ff0a0d");
});
