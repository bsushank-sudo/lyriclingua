"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// ---------------------------------------------------------------------------
// LyricLingua local-first store. EVERYTHING here lives in the browser's
// localStorage, namespaced by the signed-in username. The server never sees
// any of this data.
// ---------------------------------------------------------------------------

export interface WordEntry {
  id: string; // `${lang}:${word.toLowerCase()}`
  word: string;
  base: string;
  meaning: string;
  note: string;
  lang: string;
  songId: string;
  songTitle: string;
  artist: string;
  sourceLine: string;
  learnedAt: number;
  seen: number;
  known: number;
  again: number;
}

/** A word about to enter the log — stats are filled in by the store. */
export type NewWordEntry = Omit<WordEntry, "learnedAt" | "seen" | "known" | "again">;

/** Where a shelf song should resume: the first line not yet learned. */
export function resumeStart(p: SongProgress): number {
  if (p.completedAt) return 0; // rereading a finished song starts from line 1
  if (typeof p.total === "number" && p.total > 0) {
    const done = new Set(p.linesDone);
    for (let i = 0; i < p.total; i++) if (!done.has(i)) return i;
    return Math.max(0, Math.min(p.lastLine, p.total - 1));
  }
  return p.lastLine;
}

export interface AiCard {
  id: string;
  word: string;
  cloze: string;
  full: string;
  translation: string;
  hint: string;
  lang: string;
  createdAt: number;
}

export interface SongProgress {
  title: string;
  artist: string;
  lang: string;
  linesDone: number[];
  lastLine: number;
  sessions: number;
  updatedAt: number;
  /** Total number of lyric lines in the song (filled in once lyrics load). */
  total?: number;
  /** Set when the learner has covered every line of the song. */
  completedAt?: number;
}

export interface TutorMsg {
  role: "user" | "assistant";
  content: string;
  at: number;
}

export interface Settings {
  autoPlayAudio: boolean;
  autoRevealTranslation: boolean;
  ttsVoice: string;
  ttsSpeed: number;
  engine: PronunciationEngine;
  nativeVoiceId: string | null;
}

/** How pronunciation playback is produced. */
export type PronunciationEngine = "auto" | "device" | "cloud" | "ai";

interface AppState {
  owner: string;
  knownLang: string;
  targetLang: string;
  words: WordEntry[];
  songs: Record<string, SongProgress>;
  aiCards: AiCard[];
  tutorMessages: TutorMsg[];
  settings: Settings;
  _hydrated: boolean;

  setHydrated: (v: boolean) => void;
  setOwner: (owner: string) => void;
  setLanguages: (known: string, target: string) => void;
  addWords: (entries: NewWordEntry[]) => number;
  removeWord: (id: string) => void;
  gradeWord: (id: string, grade: "known" | "again") => void;
  recordLine: (songId: string, title: string, artist: string, lang: string, lineIndex: number, total?: number) => void;
  /** Puts a song on the shelf the moment a session opens (never resets it). */
  startSong: (songId: string, title: string, artist: string, lang: string, total?: number) => void;
  finishSession: (songId: string) => void;
  /** Remember the song's total line count (only updates songs already on the shelf). */
  updateSongTotal: (songId: string, total: number) => void;
  /** Mark a song as fully learned (every line covered). */
  completeSong: (songId: string) => void;
  /** Start the song over from line 1 (like rereading a book). */
  restartSong: (songId: string) => void;
  /** Take a song off the shelf entirely. */
  removeSong: (songId: string) => void;
  setSettings: (patch: Partial<Settings>) => void;
  addAiCards: (cards: AiCard[]) => number;
  setTutorMessages: (msgs: TutorMsg[]) => void;
  resetProgress: () => void;
  exportData: () => string;
}

// Storage is namespaced per profile: "lyriclingua:<owner>"
let activeOwner = "guest";
export function setStoreOwner(owner: string) {
  activeOwner = owner;
  Promise.resolve(useAppStore.persist.rehydrate()).then(() => {
    // Record which profile this namespace belongs to (kept on-device).
    useAppStore.setState({ owner, _hydrated: true });
  });
}

const namespacedStorage = createJSONStorage(() => ({
  getItem: (name) => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(`${name}:${activeOwner}`);
  },
  setItem: (name, value) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(`${name}:${activeOwner}`, value);
  },
  removeItem: (name) => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(`${name}:${activeOwner}`);
  },
}));

const DEFAULT_SETTINGS: Settings = {
  autoPlayAudio: true,
  autoRevealTranslation: true,
  ttsVoice: "kazi",
  ttsSpeed: 0.9,
  engine: "auto",
  nativeVoiceId: null,
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      owner: "guest",
      knownLang: "en",
      targetLang: "it",
      words: [],
      songs: {},
      aiCards: [],
      tutorMessages: [],
      settings: { ...DEFAULT_SETTINGS },
      _hydrated: false,

      setHydrated: (v) => set({ _hydrated: v }),

      setOwner: (owner) => set({ owner }),

      setLanguages: (known, target) => set({ knownLang: known, targetLang: target }),

      addWords: (entries) => {
        const map = new Map(get().words.map((w) => [w.id, w]));
        let added = 0;
        const now = Date.now();
        for (const e of entries) {
          const existing = map.get(e.id);
          if (existing) {
            map.set(e.id, { ...existing, seen: existing.seen + 1 });
          } else {
            added += 1;
            map.set(e.id, { ...e, learnedAt: now, seen: 1, known: 0, again: 0 });
          }
        }
        set({ words: Array.from(map.values()) });
        return added;
      },

      removeWord: (id) => set({ words: get().words.filter((w) => w.id !== id) }),

      gradeWord: (id, grade) => {
        set({
          words: get().words.map((w) =>
            w.id === id
              ? { ...w, seen: w.seen + 1, known: grade === "known" ? w.known + 1 : w.known, again: grade === "again" ? w.again + 1 : w.again }
              : w,
          ),
        });
      },

      recordLine: (songId, title, artist, lang, lineIndex, total) => {
        const songs = { ...get().songs };
        const prev = songs[songId] ?? {
          title,
          artist,
          lang,
          linesDone: [],
          lastLine: 0,
          sessions: 0,
          updatedAt: Date.now(),
        };
        const linesDone = prev.linesDone.includes(lineIndex)
          ? prev.linesDone
          : [...prev.linesDone, lineIndex];
        songs[songId] = {
          ...prev,
          title,
          artist,
          lang,
          linesDone,
          lastLine: Math.max(prev.lastLine, lineIndex + 1),
          total: total ?? prev.total,
          updatedAt: Date.now(),
        };
        set({ songs });
      },

      startSong: (songId, title, artist, lang, total) => {
        const songs = { ...get().songs };
        if (!songs[songId]) {
          songs[songId] = { title, artist, lang, linesDone: [], lastLine: 0, sessions: 0, updatedAt: Date.now(), total };
          set({ songs });
        }
      },

      finishSession: (songId) => {
        const songs = { ...get().songs };
        const prev = songs[songId];
        if (prev) songs[songId] = { ...prev, sessions: prev.sessions + 1, updatedAt: Date.now() };
        set({ songs });
      },

      updateSongTotal: (songId, total) => {
        const songs = { ...get().songs };
        const prev = songs[songId];
        if (!prev || prev.total === total) return;
        songs[songId] = { ...prev, total, updatedAt: prev.updatedAt };
        set({ songs });
      },

      completeSong: (songId) => {
        const songs = { ...get().songs };
        const prev = songs[songId];
        if (prev && !prev.completedAt) songs[songId] = { ...prev, completedAt: Date.now(), updatedAt: Date.now() };
        set({ songs });
      },

      restartSong: (songId) => {
        const songs = { ...get().songs };
        const prev = songs[songId];
        if (prev)
          songs[songId] = {
            ...prev,
            linesDone: [],
            lastLine: 0,
            completedAt: undefined,
            updatedAt: Date.now(),
          };
        set({ songs });
      },

      removeSong: (songId) => {
        const songs = { ...get().songs };
        delete songs[songId];
        set({ songs });
      },

      setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),

      addAiCards: (cards) => {
        const map = new Map(get().aiCards.map((c) => [c.id, c]));
        let added = 0;
        for (const c of cards) {
          if (!map.has(c.id)) {
            map.set(c.id, c);
            added += 1;
          }
        }
        set({ aiCards: Array.from(map.values()) });
        return added;
      },

      setTutorMessages: (msgs) => set({ tutorMessages: msgs.slice(-60) }),

      resetProgress: () => set({ words: [], songs: {}, aiCards: [], tutorMessages: [] }),

      exportData: () => {
        const { owner, knownLang, targetLang, words, songs, aiCards, settings, tutorMessages } = get();
        return JSON.stringify(
          { app: "LyricLingua", owner, knownLang, targetLang, words, songs, aiCards, settings, tutorMessages, exportedAt: new Date().toISOString() },
          null,
          2,
        );
      },
    }),
    {
      name: "lyriclingua",
      version: 2,
      storage: namespacedStorage,
      skipHydration: true,
      partialize: (s) => ({
        owner: s.owner,
        knownLang: s.knownLang,
        targetLang: s.targetLang,
        words: s.words,
        songs: s.songs,
        aiCards: s.aiCards,
        tutorMessages: s.tutorMessages,
        settings: s.settings,
      }),
      // Fill in new pronunciation settings for profiles saved at version 1.
      migrate: (persisted) => {
        const p = (persisted ?? {}) as Partial<AppState>;
        const merged: Partial<AppState> = { ...p };
        merged.settings = { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) };
        return merged as AppState;
      },
      onRehydrateStorage: () => (state) => {
        if (state) state.setHydrated(true);
      },
    },
  ),
);
