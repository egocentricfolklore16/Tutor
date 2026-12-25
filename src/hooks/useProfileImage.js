import { useCallback, useEffect, useState } from "react";
import { isImagePath, profileImages } from "../lib/profileImages.js";

/** Turns profiles.user_img into a link. url is null while loading, or when there is no picture. */
export function useProfileImage(path) {
  const [loaded, setLoaded] = useState({ path: null, url: null });
  const [failures, setFailures] = useState({ path: null, count: 0 });
  const failCount = failures.path === path ? failures.count : 0;

  useEffect(() => {
    if (!isImagePath(path) || failCount > 1) return undefined;
    let active = true;
    profileImages.get(path).then((url) => {
      if (active) setLoaded({ path, url });
    });
    return () => { active = false; };
  }, [path, failCount]);

  // The first failure may be an expired link, so ask for a new one. After that, show the initial.
  const onError = useCallback(() => {
    profileImages.forget(path);
    setLoaded({ path: null, url: null });
    setFailures((previous) => ({ path, count: previous.path === path ? previous.count + 1 : 1 }));
  }, [path]);

  const url = failCount > 1 || !path ? null : loaded.path === path ? loaded.url : profileImages.peek(path);
  return { url, onError };
}
