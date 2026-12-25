import React, { useState, useEffect, useRef, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import {
  normalizeMathDelimiters,
  sanitizePartialMarkdown,
} from "../../../lib/sanitizePartialMarkdown.js";

const FRAME_MS = 18;
// Long answers type faster, so no reply takes longer than this to appear.
const MAX_TYPING_MS = 2500;

const TypewriterText = ({
  text = "",
  shouldAnimate = true,
  isPartial = false,
  onComplete,
  onTick,
  reducedMotion = false,
  components = {},
}) => {
  const fullText = String(text || "");

  // Check prefers-reduced-motion from window media query if not passed
  const prefersReducedMotion =
    reducedMotion ||
    (typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const startFullyRendered = !shouldAnimate || prefersReducedMotion || !fullText;

  const [displayedLength, setDisplayedLength] = useState(() =>
    startFullyRendered ? fullText.length : 0
  );
  const [isTyping, setIsTyping] = useState(() => !startFullyRendered);

  const animRef = useRef(null);
  const lastTimeRef = useRef(0);
  const onCompleteRef = useRef(onComplete);
  const onTickRef = useRef(onTick);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onTickRef.current = onTick;
  }, [onTick]);

  const finishImmediately = useCallback(() => {
    setDisplayedLength(fullText.length);
    setIsTyping(false);
    if (animRef.current) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    if (onCompleteRef.current) {
      onCompleteRef.current();
    }
  }, [fullText.length]);

  useEffect(() => {
    if (startFullyRendered) {
      setDisplayedLength(fullText.length);
      setIsTyping(false);
      return;
    }

    let currentLen = 0;
    const charsPerFrame = Math.max(3, Math.ceil(fullText.length / (MAX_TYPING_MS / FRAME_MS)));
    setDisplayedLength(0);
    setIsTyping(true);

    const step = (timestamp) => {
      if (!lastTimeRef.current) lastTimeRef.current = timestamp;
      const elapsed = timestamp - lastTimeRef.current;

      if (elapsed >= FRAME_MS) {
        lastTimeRef.current = timestamp;
        currentLen = Math.min(currentLen + charsPerFrame, fullText.length);
        setDisplayedLength(currentLen);

        if (onTickRef.current) {
          onTickRef.current();
        }

        if (currentLen >= fullText.length) {
          setIsTyping(false);
          if (onCompleteRef.current) {
            onCompleteRef.current();
          }
          return;
        }
      }

      animRef.current = requestAnimationFrame(step);
    };

    lastTimeRef.current = 0;
    animRef.current = requestAnimationFrame(step);

    return () => {
      if (animRef.current) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    };
  }, [fullText, startFullyRendered]);

  const rawPartial = fullText.slice(0, displayedLength);
  const normalizedMarkdown = normalizeMathDelimiters(isTyping ? rawPartial : fullText);
  const sanitizedMarkdown = isTyping || isPartial
    ? sanitizePartialMarkdown(normalizedMarkdown)
    : normalizedMarkdown;

  return (
    <div
      onClick={isTyping ? finishImmediately : undefined}
      className={`relative ${isTyping ? "cursor-pointer group/typewriter" : ""}`}
      title={isTyping ? "Click to show the full answer" : undefined}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        components={components}
      >
        {sanitizedMarkdown}
      </ReactMarkdown>

      {(isTyping || isPartial) && (
        <span
          className="inline-block w-[2px] h-[1.1em] bg-emerald-600 dark:bg-emerald-400 align-middle motion-safe:animate-pulse ml-0.5"
          aria-hidden="true"
        />
      )}
    </div>
  );
};

export default TypewriterText;
