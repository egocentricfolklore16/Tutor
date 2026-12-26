import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { titleFor } from "../../app/pages.js";

/** Names each page in the browser tab, and tells screen readers when a new page has opened. */
export default function PageTitle({ signedIn }) {
  const { pathname } = useLocation();
  const title = titleFor(pathname, signedIn);
  const previous = useRef(title);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    document.title = title;
    // The browser itself reads the title of the first page.
    if (previous.current !== title) setAnnouncement(title.split(" | ")[0]);
    previous.current = title;
  }, [title]);

  return <p className="sr-only" aria-live="polite">{announcement}</p>;
}
