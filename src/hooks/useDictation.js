import { useCallback, useEffect, useRef, useState } from "react";

const SpeechRecognition =
  typeof window !== "undefined" ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

const ERRORS = {
  "not-allowed": "Microphone access is blocked. Allow it in your browser settings to dictate notes.",
  "service-not-allowed": "Your browser doesn't allow dictation here.",
  "audio-capture": "No microphone was found.",
  network: "Dictation needs an internet connection.",
};

/** Turns speech into text with the browser's own recognition. onFinish gets the full text once. */
export function useDictation({ onFinish, onError }) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recognitionRef = useRef(null);
  const callbacksRef = useRef({ onFinish, onError });
  callbacksRef.current = { onFinish, onError };

  const start = useCallback(() => {
    if (!SpeechRecognition || recognitionRef.current) return;
    const recognition = new SpeechRecognition();
    let text = "";
    let failure = "";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";
    recognition.onresult = (event) => {
      text = Array.from(event.results, (result) => result[0].transcript.trim()).join(" ").trim();
      setTranscript(text);
    };
    recognition.onerror = (event) => {
      failure = ERRORS[event.error] || "";
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
      setTranscript("");
      if (failure) callbacksRef.current.onError?.(failure);
      if (text) callbacksRef.current.onFinish?.(text);
      else if (!failure) callbacksRef.current.onError?.("No speech was heard. Please try again.");
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      callbacksRef.current.onError?.("Dictation couldn't start. Please try again.");
    }
  }, []);

  const stop = useCallback(() => recognitionRef.current?.stop(), []);

  // Leaving the page saves what was said so far.
  useEffect(() => () => recognitionRef.current?.stop(), []);

  return { isSupported: Boolean(SpeechRecognition), isListening, transcript, start, stop };
}
