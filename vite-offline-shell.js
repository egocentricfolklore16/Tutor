import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// What a student needs to open the app review cards and use notes without a connection. Other pages are saved when visited.
const OFFLINE_MODULES = [
  "index.html",
  "src/app/Layout.jsx",
  "src/components/Dashboard/Overview.jsx",
  "src/components/Review/ReviewPage.jsx",
  "src/components/Library/Library.jsx",
  "src/components/Study/NoteDetail.jsx",
  "src/features/guide/LumoGuide.tsx",
  "src/features/guide/HelpLauncher.tsx",
];

/** Those modules' files, with everything they import. */
export function offlineFiles(bundle, modules = OFFLINE_MODULES) {
  const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
  const files = new Set();
  const add = (chunk) => {
    if (!chunk || files.has(chunk.fileName)) return;
    files.add(chunk.fileName);
    chunk.viteMetadata?.importedCss.forEach((css) => files.add(css));
    chunk.viteMetadata?.importedAssets?.forEach((asset) => /nunito-latin-wght-normal/.test(asset) && files.add(asset));
    chunk.imports.forEach((name) => add(bundle[name]));
  };
  modules.forEach((module) => {
    const chunk = chunks.find((file) => file.moduleIds.some((id) => id.endsWith(`/${module}`)));
    if (!chunk) throw new Error(`The offline page list names ${module}, but the build has no such page.`);
    add(chunk);
  });
  return [...files].sort().map((file) => `/${file}`);
}

/** Tells the service worker which files belong to this build. */
export default function offlineShell() {
  return {
    name: "offline-shell",
    apply: "build",
    async writeBundle({ dir }, bundle) {
      const path = join(dir, "sw.js");
      const source = await readFile(path, "utf8");
      const files = offlineFiles(bundle);
      const version = createHash("sha256").update(source + files.join() + bundle["index.html"].source).digest("hex").slice(0, 12);
      const filled = source
        .replace("const VERSION = 'dev';", `const VERSION = '${version}';`)
        .replace("const APP_FILES = [];", `const APP_FILES = ${JSON.stringify(files)};`);
      if (!filled.includes(version) || !filled.includes(files[0])) throw new Error("sw.js has no place for the list of files.");
      await writeFile(path, filled);
    },
  };
}
