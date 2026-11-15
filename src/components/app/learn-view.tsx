"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Eye,
  Home,
  Layers,
  Loader2,
  Pause,
  Plus,
  RotateCcw,
  Settings2,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { WordChip } from "./word-chip";
import { api, type TranslateLineResult, type TranslateWord } from "@/lib/api";
import { langName } from "@/lib/languages";
import { useAppStore, type NewWordEntry, type PronunciationEngine } from "@/lib/store";
import { useSpeech, type Engine } from "@/hooks/use-speech";
import { voicesForLang } from "@/lib/speech";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { LearningSession, MainView } from "./types";

const VOICES = [
  { value: "kazi", label: "Kazi — clear standard" },
  { value: "jam", label: "Jam — warm" },
  { value: "tongtong", label: "Tongtong — friendly" },
  { value: "xiaochen", label: "Xiaochen — calm" },
  { value: "douji", label: "Douji — natural" },
  { value: "luodo", label: "Luodo — expressive" },
  { value: "chuichui", label: "Chuichui — playful" },
];

function EnginePill({ engine, voiceLang }: { engine: Engine; voiceLang?: string }) {
  const cfg =
    engine === "device"
      ? {
          label: `Native ${voiceLang ?? "voice"}`,
          cls: "border-primary/40 bg-primary/10 text-primary",
          title: "Pronounced by a native voice installed on this device",
        }
      : engine === "cloud"
        ? {
            label: "Cloud native voice",
            cls: "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
            title: "Per-language cloud voice with native pronunciation",
          }
        : {
            label: "Basic AI voice",
            cls: "border-border bg-secondary text-muted-foreground",
            title:
              "Generic fallback voice. Open this app in Chrome or Edge (or install an " +
              "Italian voice in your system settings) for native pronunciation.",
          };
  return (
    <span
      title={cfg.title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${cfg.cls}`}
    >
      <span className="size-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {cfg.label}
    </span>
  );
}

type TranslationState =
  | { status: "loading" }
  | { status: "error"; message?: string }
  | { status: "ready"; data: TranslateLineResult };

/** Where a chunk ends: shows "mark as done & next lines" or the song finale. */
interface Checkpoint {
  /** Absolute index of the first line of the NEXT chunk (=== total when done). */
  nextStart: number;
  /** New words picked up during this whole run. */
  added: number;
}

interface LearnViewProps {
  session: LearningSession;
  onExit: () => void;
  onFinish: (nextView?: MainView) => void;
  /** Keeps the run's start position in sync so view switches resume correctly. */
  onSessionAdvance: (startIndex: number) => void;
  onLineChange?: (line: string | null) => void;
}

export function LearnView({ session, onExit, onFinish, onSessionAdvance, onLineChange }: LearnViewProps) {
  // The session keeps the FULL lyric sheet; we walk it chunk by chunk so a
  // 20-line song studied 1 line at a time keeps going until line 20.
  const total = session.lines.length;
  const [chunkStart, setChunkStart] = useState(() =>
    Math.min(session.startIndex, Math.max(0, total - 1)),
  );
  const [idx, setIdx] = useState(0);
  const [translations, setTranslations] = useState<Record<string, TranslationState>>({});
  const [revealed, setRevealed] = useState(() => useAppStore.getState().settings.autoRevealTranslation);
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null);
  const addedRef = useRef(0);
  const markedRef = useRef(0);
  const inflightRef = useRef(new Set<string>());
  const autoRetryRef = useRef(new Map<string, number>());

  const targetLang = useAppStore((s) => s.targetLang);
  const knownLang = useAppStore((s) => s.knownLang);
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const addWords = useAppStore((s) => s.addWords);
  const removeWord = useAppStore((s) => s.removeWord);
  const recordLine = useAppStore((s) => s.recordLine);
  const startSong = useAppStore((s) => s.startSong);
  const finishSession = useAppStore((s) => s.finishSession);
  const completeSong = useAppStore((s) => s.completeSong);
  const songProgress = useAppStore((s) => s.songs[session.track.id]);
  const storeWords = useAppStore((s) => s.words);
  const wordsTotal = useAppStore((s) => s.words.length);
  const { speak, isLoading, activeEngine, deviceVoice, deviceVoices } = useSpeech();
  const deviceVoiceOptions = useMemo(() => voicesForLang(targetLang, deviceVoices), [targetLang, deviceVoices]);

  // What the pill should show before anything has played yet.
  const previewEngine: Engine =
    settings.engine === "ai"
      ? "ai"
      : settings.engine === "cloud"
        ? "cloud"
        : deviceVoice
          ? "device"
          : "cloud";

  const chunk = useMemo(
    () => session.lines.slice(chunkStart, chunkStart + session.linesPerSession),
    [session.lines, chunkStart, session.linesPerSession],
  );
  const line = chunk[idx];
  const state = line ? translations[line.text] : undefined;
  const linesLearned = songProgress?.linesDone.length ?? 0;

  // Opening a session puts the song on the shelf immediately, even if the
  // learner ends up skipping every line — the promise is "it stays here".
  useEffect(() => {
    startSong(session.track.id, session.track.trackName, session.track.artistName, targetLang, total);
    // A study stop is counted when the learner leaves with some progress.
    return () => {
      if (markedRef.current > 0) useAppStore.getState().finishSession(session.track.id);
    };
  }, []);

  // Fetch translation for the current line (deduped by an in-flight set so
  // state only updates asynchronously, from the request callbacks).
  /** Transient AI blips heal themselves: clear the error after a short
   *  backoff so the effect re-requests, up to two automatic attempts. */
  function scheduleAutoRetry(text: string) {
    const attempts = autoRetryRef.current.get(text) ?? 0;
    if (attempts >= 2) return; // manual "Try again" remains available
    autoRetryRef.current.set(text, attempts + 1);
    setTimeout(
      () =>
        setTranslations((prev) => {
          const next = { ...prev };
          delete next[text];
          return next;
        }),
      2500 + attempts * 1500,
    );
  }

  useEffect(() => {
    if (!line || checkpoint) return;
    const text = line.text;
    if (translations[text] || inflightRef.current.has(text)) return;
    inflightRef.current.add(text);
    api.learn
      .translate({
        songTitle: session.track.trackName,
        artist: session.track.artistName,
        targetLang: langName(targetLang),
        knownLang: langName(knownLang),
        lines: [text],
      })
      .then((res) => {
        const first = res.results[0] ?? null;
        setTranslations((prev) =>
          first
            ? { ...prev, [text]: { status: "ready", data: first } }
            : { ...prev, [text]: { status: "error", message: res.notice } },
        );
        if (!first) scheduleAutoRetry(text);
      })
      .catch((err) => {
        setTranslations((prev) => ({
          ...prev,
          [text]: { status: "error", message: err instanceof Error ? err.message : undefined },
        }));
        scheduleAutoRetry(text);
      })
      .finally(() => {
        inflightRef.current.delete(text);
      });
  }, [line, translations, checkpoint, session.track, targetLang, knownLang]);

  // Auto-play audio when a line is ready
  useEffect(() => {
    if (state?.status === "ready" && settings.autoPlayAudio && line && !checkpoint) {
      void speak(line.text, targetLang).catch(() => undefined);
    }
  }, [state?.status, idx, chunkStart, settings.autoPlayAudio, line, checkpoint, targetLang]);

  // Report the current line to the tutor context (and clear it on unmount)
  useEffect(() => {
    onLineChange?.(line?.text ?? null);
    return () => onLineChange?.(null);
  }, [idx, line, onLineChange]);

  // A fresh chunk starts at the top of the page.
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [chunkStart]);

  // When every line of the song has been covered, mark it complete once.
  const songJustCompleted =
    checkpoint !== null && checkpoint.nextStart >= total && linesLearned >= total && !songProgress?.completedAt;
  useEffect(() => {
    if (songJustCompleted) completeSong(session.track.id);
  }, [songJustCompleted, completeSong, session.track.id]);

  const wordIds = useMemo(() => new Set(storeWords.map((w) => w.id)), [storeWords]);

  function buildEntry(w: TranslateWord): NewWordEntry {
    return {
      id: `${targetLang}:${w.word.toLowerCase()}`,
      word: w.word,
      base: w.base || w.word,
      meaning: w.meaning,
      note: w.note,
      lang: targetLang,
      songId: session.track.id,
      songTitle: session.track.trackName,
      artist: session.track.artistName,
      sourceLine: line.text,
    };
  }

  function toggleWord(w: TranslateWord) {
    const id = `${targetLang}:${w.word.toLowerCase()}`;
    if (wordIds.has(id)) {
      removeWord(id);
      toast("Removed from your word log.");
    } else {
      addWords([buildEntry(w)]);
    }
  }

  function addAllWords() {
    if (state?.status !== "ready") return;
    const added = addWords(state.data.words.map(buildEntry));
    addedRef.current += added;
    toast.success(added > 0 ? `${added} new words added to your log.` : "All words already in your log.");
  }

  function goTo(i: number) {
    setIdx(i);
    setRevealed(settings.autoRevealTranslation);
  }

  function advance() {
    if (idx + 1 < chunk.length) {
      goTo(idx + 1);
      return;
    }
    // This study chunk is finished — offer "next lines" or "pause & go home".
    setCheckpoint({
      nextStart: chunkStart + chunk.length,
      added: addedRef.current,
    });
    // Track the run's position so a mid-session view switch (flashcards,
    // word log) resumes here instead of rewinding to the first chunk.
    onSessionAdvance(chunkStart + chunk.length);
  }

  function markLearned() {
    if (state?.status === "ready") {
      const added = addWords(state.data.words.map(buildEntry));
      addedRef.current += added;
    }
    recordLine(
      session.track.id,
      session.track.trackName,
      session.track.artistName,
      targetLang,
      chunkStart + idx,
      total,
    );
    markedRef.current += 1;
    advance();
  }

  /** Chunk done, more lines to go — keep the session rolling. */
  function continueNext() {
    if (!checkpoint) return;
    setChunkStart(checkpoint.nextStart);
    setIdx(0);
    setCheckpoint(null);
    setRevealed(settings.autoRevealTranslation);
  }

  /** Reached the end with gaps — study the song again from line 1. */
  function rereadFromStart() {
    setChunkStart(0);
    setIdx(0);
    setCheckpoint(null);
    setRevealed(settings.autoRevealTranslation);
    onSessionAdvance(0);
  }

  /** Leave mid-song: progress is saved, the song stays on the shelf. */
  function pauseAndExit() {
    toast(`${session.track.trackName} stays on your shelf — resume anytime.`);
    onExit();
  }

  function retry() {
    if (!line) return;
    autoRetryRef.current.delete(line.text);
    setTranslations((prev) => {
      const next = { ...prev };
      delete next[line.text];
      return next;
    });
  }

  async function playLine() {
    if (!line) return;
    try {
      await speak(line.text, targetLang);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Audio failed.");
    }
  }

  // ---------------------------------------------------------------- checkpoint
  if (checkpoint) {
    const remaining = Math.max(0, total - checkpoint.nextStart);
    const songDone = remaining === 0 && linesLearned >= total;
    const skipped = remaining === 0 ? Math.max(0, total - linesLearned) : 0;

    if (songDone) {
      return (
        <Card className="mx-auto max-w-lg overflow-hidden">
          <CardContent className="flex flex-col items-center gap-6 p-10 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
              <Award className="size-8" />
            </span>
            <div className="space-y-1">
              <p className="font-display text-3xl font-semibold tracking-tight">Whole song learned</p>
              <p className="text-sm text-muted-foreground">
                {session.track.trackName} · {session.track.artistName}
              </p>
            </div>
            <div className="grid w-full grid-cols-3 gap-3">
              <div className="rounded-2xl bg-secondary/60 p-4">
                <p className="font-display text-2xl font-semibold">{total}</p>
                <p className="text-xs text-muted-foreground">lines completed</p>
              </div>
              <div className="rounded-2xl bg-secondary/60 p-4">
                <p className="font-display text-2xl font-semibold text-primary">{checkpoint.added}</p>
                <p className="text-xs text-muted-foreground">new words</p>
              </div>
              <div className="rounded-2xl bg-secondary/60 p-4">
                <p className="font-display text-2xl font-semibold">{wordsTotal}</p>
                <p className="text-xs text-muted-foreground">in your log</p>
              </div>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              This song is now on your shelf as completed — reread it anytime or generate flashcards from
              everything you picked up. Progress saved on this device only.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button className="gap-2 rounded-full" onClick={() => onFinish("cards")}>
                <Layers className="size-4" /> Review flashcards
              </Button>
              <Button variant="outline" className="rounded-full" onClick={() => onFinish()}>
                <Home className="size-4" /> Back to homepage
              </Button>
            </div>
          </CardContent>
        </Card>
      );
    }

    if (skipped > 0) {
      return (
        <Card className="mx-auto max-w-lg overflow-hidden">
          <CardContent className="flex flex-col items-center gap-6 p-10 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-secondary text-secondary-foreground">
              <BookOpen className="size-8" />
            </span>
            <div className="space-y-1">
              <p className="font-display text-3xl font-semibold tracking-tight">End of the song</p>
              <p className="text-sm text-muted-foreground">
                {session.track.trackName} · {session.track.artistName}
              </p>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              You reached the last line, but {skipped} {skipped === 1 ? "line was" : "lines were"} skipped
              along the way. Reread the song from line 1 to catch them, or keep it on your shelf — the
              choice is yours.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button className="gap-2 rounded-full" onClick={rereadFromStart}>
                <RotateCcw className="size-4" /> Reread from line 1
              </Button>
              <Button variant="outline" className="gap-2 rounded-full" onClick={() => onFinish()}>
                <Home className="size-4" /> Go to homepage
              </Button>
            </div>
          </CardContent>
        </Card>
      );
    }

    const nextCount = Math.min(session.linesPerSession, remaining);
    return (
      <Card className="mx-auto max-w-lg overflow-hidden">
        <CardContent className="flex flex-col items-center gap-6 p-10 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
            <Check className="size-8" />
          </span>
          <div className="space-y-1">
            <p className="font-display text-3xl font-semibold tracking-tight">Session lines done</p>
            <p className="text-sm text-muted-foreground">
              {session.track.trackName} · {session.track.artistName}
            </p>
          </div>
          <div className="w-full space-y-2">
            <Progress
              value={total > 0 ? (linesLearned / total) * 100 : 0}
              className="h-2"
              aria-label="Song progress"
            />
            <p className="text-xs text-muted-foreground">
              {linesLearned} of {total} lines learned · {remaining} to go
            </p>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Mark this session as done and keep going, or pause — the song stays on your shelf either way,
            exactly where you left it.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button className="gap-2 rounded-full px-6" onClick={continueNext}>
              <ArrowRight className="size-4" />
              Mark as done &amp; next {nextCount} {nextCount === 1 ? "line" : "lines"}
            </Button>
            <Button variant="outline" className="gap-2 rounded-full" onClick={() => onFinish()}>
              <Home className="size-4" /> Go to homepage
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ------------------------------------------------------------------- study
  return (
    <div className="mx-auto max-w-2xl">
      {/* Session header */}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" className="gap-2 rounded-full" onClick={pauseAndExit}>
          <Pause className="size-4" /> Pause
        </Button>
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="truncate font-medium">{session.track.trackName}</p>
          <p className="truncate text-xs text-muted-foreground">
            {session.track.artistName} · song line {chunkStart + idx + 1} of {total}
          </p>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" className="rounded-full" aria-label="Session settings">
              <Settings2 className="size-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 space-y-4" align="end">
            <div className="space-y-2">
              <Label>Pronunciation engine</Label>
              <Select
                value={settings.engine}
                onValueChange={(v) => setSettings({ engine: v as PronunciationEngine })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto — best available</SelectItem>
                  <SelectItem value="device">Device native voice</SelectItem>
                  <SelectItem value="cloud">Cloud native voice</SelectItem>
                  <SelectItem value="ai">Basic AI voice</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Auto prefers a native {langName(targetLang)} voice installed on your device, then a
                per-language cloud voice with correct {langName(targetLang)} phonology.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Device voice ({langName(targetLang)})</Label>
              <Select
                value={settings.nativeVoiceId ?? "auto"}
                onValueChange={(v) => setSettings({ nativeVoiceId: v === "auto" ? null : v })}
                disabled={deviceVoiceOptions.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder={`No ${langName(targetLang)} voices on this device`} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto pick (best quality)</SelectItem>
                  {deviceVoiceOptions.map((v) => (
                    <SelectItem key={v.voiceUri} value={v.voiceUri}>
                      {v.name} · {v.lang}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {deviceVoiceOptions.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  None installed here, so playback uses the cloud native voice. Opening this app in
                  Chrome or Edge usually provides native voices automatically.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Basic AI voice (last resort)</Label>
              <Select value={settings.ttsVoice} onValueChange={(v) => setSettings({ ttsVoice: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VOICES.map((v) => (
                    <SelectItem key={v.value} value={v.value}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="tts-speed">Audio speed</Label>
                <span className="text-xs text-muted-foreground">{settings.ttsSpeed.toFixed(2)}x</span>
              </div>
              <Slider
                id="tts-speed"
                min={0.5}
                max={1.5}
                step={0.05}
                value={[settings.ttsSpeed]}
                onValueChange={(v) => setSettings({ ttsSpeed: v[0] ?? 1 })}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="autoplay">Auto-play audio</Label>
              <Switch
                id="autoplay"
                checked={settings.autoPlayAudio}
                onCheckedChange={(v) => setSettings({ autoPlayAudio: v })}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="autoreveal">Auto-show translation</Label>
              <Switch
                id="autoreveal"
                checked={settings.autoRevealTranslation}
                onCheckedChange={(v) => {
                  setSettings({ autoRevealTranslation: v });
                  setRevealed(v);
                }}
              />
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <div className="mt-4 space-y-2">
        <div>
          <Progress value={((idx + 1) / Math.max(1, chunk.length)) * 100} className="h-1.5" aria-label="Session progress" />
          <p className="mt-1.5 text-right text-xs text-muted-foreground">
            {idx + 1} / {chunk.length} this session
          </p>
        </div>
        <div>
          <Progress
            value={total > 0 ? (linesLearned / total) * 100 : 0}
            className="h-1"
            aria-label="Song progress"
          />
          <p className="mt-1 text-right text-xs text-muted-foreground">
            {linesLearned} / {total} lines in this song
          </p>
        </div>
      </div>

      {/* Line card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${chunkStart}-${idx}`}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.3 }}
        >
          <Card className="mt-4 overflow-hidden">
            <CardContent className="space-y-6 p-6 md:p-10">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="font-normal">
                    Line {chunkStart + idx + 1}
                  </Badge>
                  <Badge variant="outline" className="font-normal text-primary">
                    {langName(targetLang)}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 rounded-full"
                    onClick={playLine}
                    disabled={!line}
                  >
                    {line && isLoading(line.text) ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Volume2 className="size-4" />
                    )}
                    <span className="hidden sm:inline">Play in {langName(targetLang)}</span>
                    <span className="sm:hidden">Play</span>
                  </Button>
                  <EnginePill engine={activeEngine ?? previewEngine} voiceLang={deviceVoice?.lang} />
                </div>
              </div>

              {state?.status === "loading" || !state ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-3/4" />
                  <Skeleton className="h-6 w-1/2" />
                  <Skeleton className="h-24 w-full" />
                </div>
              ) : state.status === "error" ? (
                <div className="flex flex-col items-center gap-4 py-8 text-center">
                  <p className="text-sm text-muted-foreground">
                    {state.message ?? "The translation service hiccuped on this line."}
                  </p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    It usually recovers within a few seconds — we retry automatically. Or tap Try again now.
                  </p>
                  <Button variant="outline" className="gap-2 rounded-full" onClick={retry}>
                    <RotateCcw className="size-4" /> Try again
                  </Button>
                </div>
              ) : (
                <>
                  <div>
                    <p
                      className={cn(
                        "font-display font-medium leading-snug tracking-tight",
                        line.text.length > 70
                          ? "text-xl sm:text-2xl md:text-3xl"
                          : "text-2xl sm:text-3xl md:text-4xl",
                      )}
                    >
                      {line.text}
                    </p>
                    {state.data.romanization && (
                      <p className="mt-2 text-sm italic text-muted-foreground">{state.data.romanization}</p>
                    )}
                  </div>

                  {revealed ? (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="border-l-2 border-primary/40 pl-4"
                    >
                      <p className="text-base leading-relaxed text-foreground/85 md:text-xl">
                        {state.data.translation}
                      </p>
                    </motion.div>
                  ) : (
                    <Button variant="outline" className="gap-2 rounded-full" onClick={() => setRevealed(true)}>
                      <Eye className="size-4" /> Reveal translation
                    </Button>
                  )}

                  <div className="space-y-3 border-t pt-5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Every word, explained — tap a word
                    </p>
                    {state.data.words.length === 0 ? (
                      <p className="rounded-lg border border-dashed px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                        Word-by-word breakdown is turned off on this host — the line above was translated by the free
                        machine translator. It unlocks automatically once the AI service is configured
                        (ZAI_BASE_URL + ZAI_API_KEY — see DEPLOY.md, step 6).
                      </p>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-2">
                          {state.data.words.map((w, i) => (
                            <WordChip
                              key={`${w.word}-${i}`}
                              word={w}
                              lang={targetLang}
                              added={wordIds.has(`${targetLang}:${w.word.toLowerCase()}`)}
                              onToggle={toggleWord}
                            />
                          ))}
                        </div>
                        <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={addAllWords}>
                          <Plus className="size-3.5" /> Add all {state.data.words.length} words to log
                        </Button>
                      </>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </AnimatePresence>

      {/* Line navigation */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          size="icon"
          className="rounded-full"
          onClick={() => goTo(Math.max(0, idx - 1))}
          disabled={idx === 0}
          aria-label="Previous line"
        >
          <ArrowLeft className="size-4" />
        </Button>
        <Button variant="ghost" className="gap-2 rounded-full" onClick={advance}>
          Skip line <ArrowRight className="size-4" />
        </Button>
        <Button
          className="gap-2 rounded-full px-6"
          onClick={markLearned}
          disabled={state?.status !== "ready"}
        >
          {state?.status === "ready" ? (
            <>
              <Check className="size-4" /> Mark learned and continue
            </>
          ) : (
            <>
              <Loader2 className="size-4 animate-spin" /> Translating...
            </>
          )}
        </Button>
      </div>

      <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
        <BookOpen className="size-3.5 shrink-0" /> Marking a line learned adds its words to your on-device
        word log. When this session&apos;s lines are done, continue with the next ones or pause — the song
        stays on your shelf until every line is learned.
      </p>
    </div>
  );
}
