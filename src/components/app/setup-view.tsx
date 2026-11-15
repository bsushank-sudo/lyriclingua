"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  ListMusic,
  Loader2,
  Music4,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, type LyricsResponse, type TrackSummary } from "@/lib/api";
import { CURATED, LANGUAGES, langName } from "@/lib/languages";
import { useAppStore, resumeStart, type SongProgress } from "@/lib/store";
import { useDebounce } from "@/hooks/use-debounce";
import { toast } from "sonner";
import type { LearningSession } from "./types";

const LINE_OPTIONS = ["1", "2", "4", "8", "all"] as const;
type LineOption = (typeof LINE_OPTIONS)[number];

function ShelfCard({
  id,
  progress,
  onOpen,
}: {
  id: string;
  progress: SongProgress;
  onOpen: (t: { id: string; trackName: string; artistName: string }) => void;
}) {
  const restartSong = useAppStore((s) => s.restartSong);
  const removeSong = useAppStore((s) => s.removeSong);
  const completed = Boolean(progress.completedAt);
  const covered = progress.linesDone.length;
  const pct = progress.total ? (covered / progress.total) * 100 : 0;

  return (
    <div className="rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40">
      <button
        type="button"
        onClick={() => onOpen({ id, trackName: progress.title, artistName: progress.artist })}
        className="group flex w-full items-center gap-3 rounded-xl text-left outline-ring"
        aria-label={`Open ${progress.title} on your shelf`}
      >
        <span
          className={
            completed
              ? "grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"
              : "grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground"
          }
        >
          {completed ? <Award className="size-5" /> : <BookOpen className="size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-medium">{progress.title}</span>
            <Badge variant="outline" className="shrink-0 font-normal text-muted-foreground">
              {langName(progress.lang)}
            </Badge>
          </span>
          <span className="block truncate text-xs text-muted-foreground">{progress.artist}</span>
        </span>
        <ChevronRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </button>

      <div className="mt-3 space-y-1.5">
        {completed ? (
          <p className="text-xs font-medium text-primary">Completed — reread anytime</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {covered}
            {progress.total ? ` / ${progress.total}` : ""} lines learned · resume near line{" "}
            {resumeStart(progress) + 1}
          </p>
        )}
        {progress.total ? (
          <Progress value={pct} className="h-1" aria-label={`${progress.title} progress`} />
        ) : null}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {progress.sessions} {progress.sessions === 1 ? "session" : "sessions"} ·{" "}
          {new Date(progress.updatedAt).toLocaleDateString()}
        </p>
        <div className="flex items-center gap-1">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 rounded-full text-muted-foreground hover:text-foreground"
                aria-label={`Read ${progress.title} again from line 1`}
                title="Read again from line 1"
              >
                <RotateCcw className="size-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Read &ldquo;{progress.title}&rdquo; again?</AlertDialogTitle>
                <AlertDialogDescription>
                  The song restarts from line 1, like rereading a book. Your saved words and flashcards
                  are kept — only this song&apos;s line progress resets.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Not now</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    restartSong(id);
                    toast(`Starting “${progress.title}” over from line 1.`);
                  }}
                >
                  Read again
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 rounded-full text-muted-foreground hover:text-destructive"
                aria-label={`Remove ${progress.title} from your shelf`}
                title="Remove from shelf"
              >
                <Trash2 className="size-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove &ldquo;{progress.title}&rdquo; from your shelf?</AlertDialogTitle>
                <AlertDialogDescription>
                  Its line progress disappears from the shelf. Words you already learned stay in your
                  word log and flashcards.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep it</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90"
                  onClick={() => {
                    removeSong(id);
                    toast("Removed from your shelf.");
                  }}
                >
                  Remove
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  );
}

export function SetupView({ onStart }: { onStart: (session: LearningSession) => void }) {
  const targetLang = useAppStore((s) => s.targetLang);
  const knownLang = useAppStore((s) => s.knownLang);
  const setLanguages = useAppStore((s) => s.setLanguages);
  const songs = useAppStore((s) => s.songs);

  const [query, setQuery] = useState("");
  const debounced = useDebounce(query, 450);
  const [results, setResults] = useState<TrackSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [autoPick, setAutoPick] = useState(false);
  const seqRef = useRef(0);

  const [selected, setSelected] = useState<LyricsResponse | null>(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [failedTrack, setFailedTrack] = useState<{ id: string; trackName: string; artistName: string } | null>(null);
  const [lineOption, setLineOption] = useState<LineOption>("1");
  const [startAdjust, setStartAdjust] = useState(0);
  const configRef = useRef<HTMLDivElement>(null);

  const [aiOff, setAiOff] = useState(false);

  // --- AI availability probe (hosts like Vercel/Netlify need env-var config) ---
  // /api/ai-status answers at request time: it runs a one-word test call
  // through the exact production path, so this banner only shows when the
  // AI service really is failing on this host — not on stale assumptions.
  useEffect(() => {
    let live = true;
    fetch("/api/ai-status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { testCall?: { ok: boolean; error?: string } }) => {
        if (live && d.testCall && d.testCall.ok === false) setAiOff(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // --- song search (debounced) ---
  useEffect(() => {
    const seq = ++seqRef.current;
    const q = debounced.trim();
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    api.songs
      .search(q)
      .then((tracks) => {
        if (seq === seqRef.current) setResults(tracks);
      })
      .catch((err) => {
        if (seq === seqRef.current) {
          toast.error(err instanceof Error ? err.message : "Search failed.");
          setResults([]);
        }
      })
      .finally(() => {
        if (seq === seqRef.current) setSearching(false);
      });
  }, [debounced]);

  // --- auto-pick the first result after a curated click ---
  useEffect(() => {
    if (!autoPick || !results) return;
    setAutoPick(false);
    if (results.length > 0) void selectTrack(results[0]);
  }, [results, autoPick]);

  // --- scroll config card into view ---
  useEffect(() => {
    if ((selected || loadingLyrics) && configRef.current) {
      configRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selected, loadingLyrics]);

  async function selectTrack(t: { id: string; trackName: string; artistName: string }) {
    setLoadingLyrics(true);
    setSelected(null);
    setLyricsError(null);
    setStartAdjust(0);
    try {
      // track/artist hints let the server recover when the id vanished.
      const data = await api.songs.lyrics(t.id, t.trackName, t.artistName);
      setSelected(data);
      setFailedTrack(null);
      // Keep the shelf's total-line count fresh (only for songs already there).
      if (useAppStore.getState().songs[t.id]) {
        useAppStore.getState().updateSongTotal(t.id, data.lines.length);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load lyrics.";
      setLyricsError(msg);
      setFailedTrack(t);
      toast.error(msg);
    } finally {
      setLoadingLyrics(false);
    }
  }

  function changeKnown(v: string) {
    if (v === targetLang) setLanguages(v, knownLang);
    else setLanguages(v, targetLang);
    setSelected(null);
  }

  function changeTarget(v: string) {
    if (v === knownLang) setLanguages(targetLang, v);
    else setLanguages(knownLang, v);
    setSelected(null);
  }

  const stored = selected ? songs[selected.id] : undefined;
  const maxStart = selected ? Math.max(0, selected.lines.length - 1) : 0;
  // A completed song defaults to a reread from line 1; otherwise resume at
  // the first line not yet learned (rereads with gaps resume correctly too).
  const baseStart = stored ? resumeStart(stored) : 0;
  const startLine = Math.min(Math.max(0, baseStart + startAdjust), maxStart);

  const slice = useMemo(() => {
    if (!selected) return [] as { timeMs: number | null; text: string }[];
    const n = lineOption === "all" ? selected.lines.length : Number(lineOption);
    return selected.lines.slice(startLine, startLine + n);
  }, [selected, lineOption, startLine]);

  function start() {
    if (!selected || slice.length === 0) return;
    onStart({
      track: {
        id: selected.id,
        trackName: selected.trackName,
        artistName: selected.artistName,
      },
      // The session carries the FULL lyric sheet so it can keep going,
      // chunk after chunk, until every line of the song is learned.
      lines: selected.lines,
      linesPerSession: lineOption === "all" ? selected.lines.length : Number(lineOption),
      startIndex: startLine,
    });
  }

  const curated = CURATED[targetLang] ?? [];
  const shelfSongs = useMemo(
    () => Object.entries(songs).sort((a, b) => b[1].updatedAt - a[1].updatedAt),
    [songs],
  );

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="grid gap-8 rounded-3xl border bg-card p-6 md:grid-cols-[1.05fr_1fr] md:p-10">
        <div className="flex flex-col justify-center gap-5">
          <div className="space-y-3">
            <Badge variant="outline" className="w-fit gap-1.5 border-primary/30 bg-primary/5 text-primary">
              <Sparkles className="size-3" /> AI-powered lyric lessons
            </Badge>
            <h1 className="font-display text-3xl font-semibold leading-[1.05] tracking-tight md:text-5xl">
              Learn {langName(targetLang)} through songs you love.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground md:text-base">
              Pick a song and choose how many lines to study. Each line comes with a natural translation,
              pronunciation audio and a word-by-word breakdown. Songs live on your shelf like books — pause
              one, start another, and come back until every line is learned.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">I speak</span>
              <Select value={knownLang} onValueChange={changeKnown}>
                <SelectTrigger className="w-36 rounded-full bg-background" aria-label="Language you speak">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => (
                    <SelectItem key={l.code} value={l.code}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <ArrowRight className="hidden size-4 text-muted-foreground sm:block" aria-hidden />
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">I&apos;m learning</span>
              <Select value={targetLang} onValueChange={changeTarget}>
                <SelectTrigger className="w-36 rounded-full bg-background" aria-label="Language you are learning">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => (
                    <SelectItem key={l.code} value={l.code}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>

          {aiOff && (
            <div className="flex max-w-xl items-start gap-3 rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/5 p-4 text-sm">
              <CloudOff className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
              <p className="leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">AI lessons are off on this host.</span> Lines will use a
                free machine translator (no word-by-word breakdown, tutor or AI cloze cards). Set{" "}
                <span className="font-mono text-xs">ZAI_BASE_URL</span>,{" "}
                <span className="font-mono text-xs">ZAI_API_KEY</span> and{" "}
                <span className="font-mono text-xs">ZAI_MODEL</span> to unlock the full experience — check{" "}
                <span className="font-mono text-xs">/api/ai-status</span> and <span className="font-mono text-xs">DEPLOY.md</span>,
                step 6.
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Badge variant="secondary" className="gap-1.5 font-normal">
              <ListMusic className="size-3" /> One line or the whole song
            </Badge>
            <Badge variant="secondary" className="gap-1.5 font-normal">
              <Volume2 className="size-3" /> Audio in {langName(targetLang)}
            </Badge>
            <Badge variant="secondary" className="gap-1.5 font-normal">
              <BookOpen className="size-3" /> Word log + flashcards
            </Badge>
          </div>
        </div>

        <div className="relative hidden items-center justify-center md:flex">
          <Image
            src="/hero.png"
            alt="Illustration of a vinyl record with music notes and speech bubbles floating upward"
            width={672}
            height={384}
            priority
            className="rounded-2xl border object-cover shadow-sm"
          />
        </div>
      </section>

      {/* Song shelf — every song ever started stays here like a book */}
      {shelfSongs.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold tracking-tight">Your song shelf</h2>
            <p className="text-xs text-muted-foreground">
              Every song you start stays here — pause, switch, reread or finish anytime.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {shelfSongs.map(([id, p]) => (
              <ShelfCard key={id} id={id} progress={p} onOpen={(t) => void selectTrack(t)} />
            ))}
          </div>
        </section>
      )}

      {/* Search */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight">Pick a song</h2>
          <p className="text-sm text-muted-foreground">
            Search any song title or artist whose lyrics are available.
          </p>
        </div>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try Bella ciao..."
            className="h-12 rounded-2xl pl-11 pr-12"
            aria-label="Search songs"
          />
          {searching && (
            <Loader2 className="absolute right-4 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>

        {results && results.length > 0 && (
          <ul className="scroll-slim max-h-96 space-y-2 overflow-y-auto pr-1" aria-label="Search results">
            {results.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => void selectTrack(t)}
                  disabled={loadingLyrics}
                  className="flex w-full items-center gap-3 rounded-2xl border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/60 disabled:opacity-60"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                    <Music4 className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{t.trackName}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {t.artistName}
                      {t.albumName ? ` · ${t.albumName}` : ""}
                    </span>
                  </span>
                  {t.hasSynced && (
                    <Badge variant="secondary" className="shrink-0 font-normal">
                      synced
                    </Badge>
                  )}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {results && results.length === 0 && !searching && (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            No lyrics found for &ldquo;{debounced}&rdquo;. Try another spelling or artist name.
          </p>
        )}
      </section>

      {/* Curated */}
      {curated.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold tracking-tight">
            {langName(targetLang)} classics to start with
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {curated.map((s) => (
              <button
                key={s.title}
                type="button"
                onClick={() => {
                  setQuery(`${s.title} ${s.artist}`);
                  setResults(null);
                  setAutoPick(true);
                }}
                className="rounded-2xl border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-accent/60"
              >
                <p className="truncate font-medium">{s.title}</p>
                <p className="truncate text-xs text-muted-foreground">{s.artist}</p>
                <p className="mt-2 truncate text-xs italic text-muted-foreground">{s.note}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Lyrics loading error — retry instead of a dead end */}
      {lyricsError && !loadingLyrics && !selected && failedTrack && (
        <section ref={configRef} className="space-y-4">
          <Card className="border-destructive/40">
            <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-destructive/10 text-destructive">
                  <CloudOff className="size-5" />
                </span>
                <div className="space-y-1">
                  <p className="font-medium">Lyrics could not be loaded</p>
                  <p className="text-sm text-muted-foreground">
                    {lyricsError} Pick another version of the song from the results, or retry — sometimes the lyrics
                    service is briefly busy.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                className="gap-2 rounded-full"
                onClick={() => failedTrack && void selectTrack(failedTrack)}
              >
                <RotateCcw className="size-4" /> Retry
              </Button>
            </CardContent>
          </Card>
        </section>
      )}

      {/* Session configuration */}
      {(loadingLyrics || selected) && (
        <section ref={configRef} className="space-y-4">
          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="font-display text-xl">
                  {selected ? selected.trackName : "Loading lyrics..."}
                </CardTitle>
                {selected && (
                  <Badge variant="secondary" className="font-normal">
                    {selected.lines.length} lines
                  </Badge>
                )}
                {selected?.hasSynced && (
                  <Badge variant="secondary" className="font-normal">
                    line-synced
                  </Badge>
                )}
                {stored && (
                  <Badge variant="outline" className="font-normal text-primary">
                    {stored.completedAt
                      ? "completed — rereading"
                      : `shelf: ${stored.linesDone.length}${
                          stored.total ? `/${stored.total}` : ""
                        } lines`}
                  </Badge>
                )}
              </div>
              {selected && <CardDescription>{selected.artistName}</CardDescription>}
            </CardHeader>

            {selected ? (
              <CardContent className="space-y-5">
                <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Lines per session
                    </p>
                    <ToggleGroup
                      type="single"
                      value={lineOption}
                      onValueChange={(v) => v && setLineOption(v as LineOption)}
                      variant="outline"
                      className="rounded-full"
                    >
                      {LINE_OPTIONS.map((o) => (
                        <ToggleGroupItem
                          key={o}
                          value={o}
                          className="rounded-full px-4 data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
                        >
                          {o === "all" ? "All lines" : `${o} ${Number(o) > 1 ? "lines" : "line"}`}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Starting line
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-8 rounded-full"
                        onClick={() => setStartAdjust((a) => Math.max(-baseStart, a - 1))}
                        aria-label="Start one line earlier"
                        disabled={startLine <= 0}
                      >
                        <ChevronLeft className="size-4" />
                      </Button>
                      <span className="w-28 text-center text-sm">
                        Line {startLine + 1} of {selected.lines.length}
                      </span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-8 rounded-full"
                        onClick={() => setStartAdjust((a) => a + 1)}
                        aria-label="Start one line later"
                        disabled={startLine >= maxStart}
                      >
                        <ChevronRight className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                {slice.length > 0 && (
                  <div className="rounded-2xl bg-secondary/60 p-4">
                    <p className="mb-1 text-xs text-muted-foreground">First line in this session</p>
                    <p className="font-display text-lg leading-snug">{slice[0].text}</p>
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  <Button size="lg" className="gap-2 rounded-full px-8" onClick={start} disabled={slice.length === 0}>
                    <Play className="size-4" /> Start session
                  </Button>
                  <Button
                    variant="ghost"
                    size="lg"
                    className="rounded-full"
                    onClick={() => {
                      setSelected(null);
                      setStartAdjust(0);
                    }}
                  >
                    Change song
                  </Button>
                </div>
              </CardContent>
            ) : (
              <CardContent className="space-y-3">
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-6 w-1/3" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            )}
          </Card>
        </section>
      )}
    </div>
  );
}
