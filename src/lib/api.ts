"use client";

// Client-side API helpers. All requests use relative paths.

export interface TrackSummary {
  id: string;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number | null;
  hasSynced: boolean;
}

export interface LyricLineApi {
  timeMs: number | null;
  text: string;
}

export interface LyricsResponse {
  id: string;
  trackName: string;
  artistName: string;
  lines: LyricLineApi[];
  hasSynced: boolean;
}

export interface TranslateWord {
  word: string;
  base: string;
  meaning: string;
  note: string;
}

export interface TranslateLineResult {
  line: string;
  translation: string;
  romanization: string | null;
  words: TranslateWord[];
  engine?: "ai" | "machine";
}

export interface AiCardApi {
  word: string;
  cloze: string;
  full: string;
  translation: string;
  hint: string;
}

async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string })?.error ?? "Request failed";
    throw new Error(msg);
  }
  return data as T;
}

async function getJSON<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string })?.error ?? "Request failed";
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  auth: {
    register: (username: string, password: string) =>
      postJSON<{ username: string }>("/api/auth/register", { username, password }),
    login: (username: string, password: string) =>
      postJSON<{ username: string }>("/api/auth/login", { username, password }),
    logout: () => postJSON<{ ok: boolean }>("/api/auth/logout", {}),
    me: async (): Promise<string | null> => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as { username?: string | null };
        return res.ok ? (data.username ?? null) : null;
      } catch {
        return null;
      }
    },
  },
  songs: {
    search: (q: string) =>
      getJSON<{ tracks: TrackSummary[] }>(`/api/songs/search?q=${encodeURIComponent(q)}`).then((d) => d.tracks),
    // track/artist act as fallback hints when the track id vanished from the
    // lyrics library — the server then looks the song up by name instead.
    lyrics: (id: string, track?: string, artist?: string) => {
      const params = new URLSearchParams();
      if (track) params.set("track", track);
      if (artist) params.set("artist", artist);
      const qs = params.toString();
      return getJSON<LyricsResponse>(
        `/api/songs/lyrics?id=${encodeURIComponent(id)}${qs ? `&${qs}` : ""}`,
      );
    },
  },
  learn: {
    // The server may return a partial batch (null entries for lines the AI
    // could not echo back exactly); the UI auto-retries those lines. When the
    // AI service is unavailable, `engine: "machine"` marks lines translated
    // by the free machine translator (translation only, no word breakdown).
    translate: (body: { songTitle: string; artist: string; targetLang: string; knownLang: string; lines: string[] }) =>
      postJSON<{
        results: (TranslateLineResult | null)[];
        partial?: boolean;
        engine?: "ai" | "machine";
        notice?: string;
      }>("/api/learn/translate", body),
  },
  tts: {
    // Per-language cloud voice (native pronunciation for the language).
    native: async (text: string, lang: string): Promise<Blob> => {
      const res = await fetch("/api/tts/native", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Native voice unavailable");
      }
      return res.blob();
    },
    // Basic generic voice (final fallback).
    audio: async (text: string, voice: string, speed: number): Promise<Blob> => {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice, speed }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Audio generation failed");
      }
      return res.blob();
    },
  },
  ai: {
    flashcards: (body: { words: { word: string; meaning: string }[]; targetLang: string; knownLang: string }) =>
      postJSON<{ cards: AiCardApi[] }>("/api/flashcards", body),
    tutor: (body: {
      messages: { role: "user" | "assistant"; content: string }[];
      targetLang: string;
      knownLang: string;
      learnedWords?: string[];
      songTitle?: string | null;
      currentLine?: string | null;
    }) => postJSON<{ reply: string }>("/api/tutor", body),
  },
};
