// Profile pictures live in a private bucket, and profiles.user_img holds the file path.
// A path is not a link, so each one is exchanged for a signed URL before it is shown.
import supabase from "./supabase.js";

const BUCKET = "user-images";
const URL_LIFETIME_SECONDS = 24 * 60 * 60;
const RENEW_EARLY_MS = 60 * 60 * 1000;
const MAX_IMAGE_SIDE = 512;

/** Only files in our own bucket are loaded: a link to another site would expose the viewer to that site. */
export function isImagePath(value) {
  return typeof value === "string" && value.includes("/") && !/^([a-z][a-z\d+.-]*:|\/)/i.test(value.trim());
}

/** Signs paths in batches, so a list of 50 people makes one request, and remembers the result. */
export function createImageSigner(signPaths, now = Date.now) {
  const cache = new Map();
  const pending = new Map();
  let queue = [];

  const flush = async () => {
    const batch = queue;
    queue = [];
    let urls = new Map();
    try {
      urls = await signPaths(batch.map((item) => item.path));
    } catch (error) {
      console.error("Unable to load profile pictures:", error);
    }
    batch.forEach(({ path, resolve }) => {
      const url = urls.get(path) || null;
      // Failures are not remembered, so the picture is tried again next time.
      if (url) cache.set(path, { url, renewAt: now() + URL_LIFETIME_SECONDS * 1000 - RENEW_EARLY_MS });
      pending.delete(path);
      resolve(url);
    });
  };

  const peek = (path) => {
    const hit = cache.get(path);
    return hit && hit.renewAt > now() ? hit.url : null;
  };

  return {
    peek,
    forget: (path) => cache.delete(path),
    get(path) {
      if (!isImagePath(path)) return Promise.resolve(null);
      const cached = peek(path);
      if (cached) return Promise.resolve(cached);
      if (!pending.has(path)) {
        pending.set(path, new Promise((resolve) => {
          queue.push({ path, resolve });
          if (queue.length === 1) setTimeout(flush, 0);
        }));
      }
      return pending.get(path);
    },
  };
}

export const profileImages = createImageSigner(async (paths) => {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, URL_LIFETIME_SECONDS);
  if (error) throw error;
  return new Map((data || []).filter((item) => item.signedUrl).map((item) => [item.path, item.signedUrl]));
});

/** Shrinks a chosen photo before upload. Throws if the browser cannot read the image. */
export async function prepareProfileImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.min(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  // JPEG has no transparency, so clear areas would turn black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("The image could not be read.");
  return blob;
}
