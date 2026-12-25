import test from "node:test";
import assert from "node:assert/strict";
import { createImageSigner, isImagePath } from "../src/lib/profileImages.js";

const signed = (paths, suffix = "") => new Map(paths.map((path) => [path, `https://files/${path}${suffix}`]));

test("only stored file paths count as pictures", () => {
  assert.equal(isImagePath("user-1/profile-a.jpg"), true);
  for (const value of [null, "", "photo.jpg", "https://evil.example/a.png", "javascript:a/b", "data:image/png;base64,a/b", "//evil.example/a.png"]) {
    assert.equal(isImagePath(value), false, String(value));
  }
});

test("a list of people is signed in one request and then remembered", async () => {
  const requests = [];
  const signer = createImageSigner(async (paths) => { requests.push(paths); return signed(paths); });
  const urls = await Promise.all([signer.get("a/1.jpg"), signer.get("b/2.jpg"), signer.get("a/1.jpg")]);
  assert.deepEqual(urls, ["https://files/a/1.jpg", "https://files/b/2.jpg", "https://files/a/1.jpg"]);
  assert.deepEqual(requests, [["a/1.jpg", "b/2.jpg"]]);
  await signer.get("a/1.jpg");
  assert.equal(requests.length, 1);
  assert.equal(signer.peek("b/2.jpg"), "https://files/b/2.jpg");
});

test("links are renewed before they expire, and on request", async () => {
  let time = 0;
  let count = 0;
  const signer = createImageSigner(async (paths) => signed(paths, `?${++count}`), () => time);
  assert.equal(await signer.get("a/1.jpg"), "https://files/a/1.jpg?1");
  time = 23 * 60 * 60 * 1000 + 1;
  assert.equal(signer.peek("a/1.jpg"), null);
  assert.equal(await signer.get("a/1.jpg"), "https://files/a/1.jpg?2");
  signer.forget("a/1.jpg");
  assert.equal(await signer.get("a/1.jpg"), "https://files/a/1.jpg?3");
});

test("a failed request shows no picture and is tried again later", async (t) => {
  t.mock.method(console, "error", () => {});
  let fail = true;
  const signer = createImageSigner(async (paths) => { if (fail) throw new Error("offline"); return signed(paths); });
  assert.equal(await signer.get("a/1.jpg"), null);
  fail = false;
  assert.equal(await signer.get("a/1.jpg"), "https://files/a/1.jpg");
});
