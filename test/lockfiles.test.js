import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

// Vercel installs with pnpm and stops if its lock file is out of date. That broke every deployment once.
test("both lock files list the same packages as package.json", () => {
  const manifest = JSON.parse(read("package.json"));
  const wanted = { ...manifest.dependencies, ...manifest.devDependencies };

  const npm = JSON.parse(read("package-lock.json")).packages[""];
  assert.deepEqual({ ...npm.dependencies, ...npm.devDependencies }, wanted, "run: npm install --package-lock-only");

  const importers = read("pnpm-lock.yaml").replace(/\r\n/g, "\n").split("\nimporters:\n")[1].split("\npackages:\n")[0];
  const pnpm = Object.fromEntries(
    [...importers.matchAll(/^ {6}'?([^\s':]+)'?:\n {8}specifier: '?([^\s']+)'?$/gm)].map(([, name, range]) => [name, range])
  );
  assert.deepEqual(pnpm, wanted, "run: npx pnpm@10 install --lockfile-only");
});
