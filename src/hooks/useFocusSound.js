import { useEffect, useRef, useState } from "react";
import { NOISES, playChime, playNoise } from "../lib/focusSound.js";

const STORAGE_KEY = "hyper-tutor-focus-sound";
const DEFAULTS = { noise: "off", volume: 30, chime: true };

function readSettings() {
  try {
    const saved = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
    return NOISES.some(({ id }) => id === saved.noise) ? saved : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

/** Background sound while `playing`, and a chime when a round or break ends. Remembered on this device. */
export function useFocusSound(playing) {
  const [settings, setSettings] = useState(readSettings);
  const player = useRef(null);
  const { noise, volume, chime } = settings;
  const volumeRef = useRef(volume);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage is blocked; the choice lasts until the page closes.
    }
  }, [settings]);

  useEffect(() => {
    if (!playing || noise === "off") return undefined;
    player.current = playNoise(noise, volumeRef.current);
    return () => {
      player.current?.stop();
      player.current = null;
    };
  }, [playing, noise]);

  useEffect(() => {
    volumeRef.current = volume;
    player.current?.setVolume(volume);
  }, [volume]);

  return {
    settings,
    change: (update) => setSettings((previous) => ({ ...previous, ...update })),
    ring: () => { if (chime) playChime(); },
  };
}
