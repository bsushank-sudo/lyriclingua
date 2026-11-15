"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { pickDeviceVoice, voicesForLang, type DeviceVoice } from "@/lib/speech";
import { useAppStore } from "@/lib/store";
import { toast } from "sonner";

// ---------------------------------------------------------------------------
// Three-layer pronunciation engine:
//   1. "device" — the browser's speechSynthesis with a true per-locale voice
//      (it-IT, ja-JP, hi-IN...). Instant, on-device, genuinely native.
//   2. "cloud"  — server-proxied per-language TTS (correct phonology per
//      language) for devices with no voices installed.
//   3. "ai"     — the basic generic voice, final fallback only.
// ---------------------------------------------------------------------------

export type Engine = "device" | "cloud" | "ai";

const g = globalThis as unknown as {
  __llAudioCache?: Map<string, { url: string; audio: HTMLAudioElement }>;
};
const cache = (g.__llAudioCache ??= new Map<string, { url: string; audio: HTMLAudioElement }>());
const MAX_CACHE = 120;

const clampSpeed = (v: number) => Math.min(1.5, Math.max(0.5, v));

export function useSpeech() {
  const targetLang = useAppStore((s) => s.targetLang);
  const nativeVoiceId = useAppStore((s) => s.settings.nativeVoiceId);

  const [allVoices, setAllVoices] = useState<DeviceVoice[]>([]);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<Engine | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Load and subscribe to the device's voice list (arrives async in Chrome).
  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis?.getVoices) return;
    const synth = window.speechSynthesis;
    const refresh = () =>
      setAllVoices(
        synth.getVoices().map((v) => ({ voiceUri: v.voiceURI, name: v.name, lang: v.lang, raw: v })),
      );
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.removeEventListener("voiceschanged", refresh);
      synth.cancel();
    };
  }, []);

  const deviceVoice = useMemo(
    () => pickDeviceVoice(targetLang, allVoices, nativeVoiceId),
    [targetLang, allVoices, nativeVoiceId],
  );
  const deviceVoices = useMemo(() => voicesForLang(targetLang, allVoices), [targetLang, allVoices]);

  const playThroughCache = useCallback(
    async (key: string, text: string, engine: Engine, fetcher: () => Promise<Blob>) => {
      let entry = cache.get(key);
      if (!entry) {
        setLoadingKey(text);
        try {
          const blob = await fetcher();
          if (blob.size < 512) throw new Error("empty audio");
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
          audio.onended = () => setSpeakingKey(null);
          entry = { url, audio };
          if (cache.size >= MAX_CACHE) {
            const oldest = cache.keys().next().value;
            if (oldest) {
              const old = cache.get(oldest);
              old?.audio.pause();
              if (old) URL.revokeObjectURL(old.url);
              cache.delete(oldest);
            }
          }
          cache.set(key, entry);
        } finally {
          setLoadingKey(null);
        }
      }
      audioRef.current?.pause();
      audioRef.current = entry.audio;
      const s = useAppStore.getState().settings;
      entry.audio.playbackRate = clampSpeed(s.ttsSpeed);
      entry.audio.currentTime = 0;
      setActiveEngine(engine);
      setSpeakingKey(text);
      try {
        await entry.audio.play();
      } catch {
        setSpeakingKey(null);
      }
    },
    [],
  );

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    audioRef.current?.pause();
    setSpeakingKey(null);
    setLoadingKey(null);
  }, []);

  /**
   * Speak `text` in language `lang` (internal code like "it").
   * Layer order respects the engine setting and always degrades gracefully.
   */
  const speak = useCallback(
    async (text: string, lang: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      // Cut whatever is currently speaking.
      window.speechSynthesis?.cancel();
      audioRef.current?.pause();
      setSpeakingKey(null);

      const s = useAppStore.getState().settings;

      // 1) Device native voice.
      if (s.engine === "auto" || s.engine === "device") {
        const voice = pickDeviceVoice(lang, allVoices, s.nativeVoiceId);
        if (voice?.raw && window.speechSynthesis) {
          try {
            const u = new SpeechSynthesisUtterance(trimmed);
            u.voice = voice.raw;
            u.lang = voice.raw.lang;
            u.rate = clampSpeed(s.ttsSpeed);
            u.onend = () => setSpeakingKey(null);
            u.onerror = () => setSpeakingKey(null);
            setActiveEngine("device");
            setSpeakingKey(trimmed);
            window.speechSynthesis.speak(u);
            return;
          } catch {
            // The device rejected this voice (rare quirk) — degrade to the
            // cloud layer instead of failing the whole request.
          }
        }
      }

      // 2) Cloud per-language voice.
      if (s.engine !== "ai") {
        const key = `cloud:${lang}:${trimmed}`;
        try {
          await playThroughCache(key, trimmed, "cloud", () => api.tts.native(trimmed, lang));
          return;
        } catch {
          // fall through to the basic voice, but say so honestly.
          toast.error("Native cloud voice unavailable — falling back to the basic AI voice.");
        }
      }

      // 3) Basic AI voice (last resort).
      const key = `ai:${s.ttsVoice}:${trimmed}`;
      await playThroughCache(key, trimmed, "ai", () => api.tts.audio(trimmed, s.ttsVoice, s.ttsSpeed));
    },
    [allVoices, playThroughCache],
  );

  const isLoading = useCallback((text: string) => loadingKey === text.trim(), [loadingKey]);
  const isSpeaking = useCallback((text: string) => speakingKey === text.trim(), [speakingKey]);

  return {
    speak,
    stop,
    isLoading,
    isSpeaking,
    activeEngine,
    deviceVoice,
    deviceVoices,
    hasDeviceVoice: deviceVoices.length > 0,
  };
}
