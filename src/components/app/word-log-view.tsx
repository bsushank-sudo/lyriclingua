"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { Download, Play, Search, Trash2, Volume2 } from "lucide-react";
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
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { langName } from "@/lib/languages";
import { useAppStore } from "@/lib/store";
import { useSpeech } from "@/hooks/use-speech";
import { toast } from "sonner";

interface WordLogViewProps {
  onGoLearn: () => void;
}

export function WordLogView({ onGoLearn }: WordLogViewProps) {
  const words = useAppStore((s) => s.words);
  const songs = useAppStore((s) => s.songs);
  const resetProgress = useAppStore((s) => s.resetProgress);
  const removeWord = useAppStore((s) => s.removeWord);
  const exportData = useAppStore((s) => s.exportData);
  const { speak, isLoading } = useSpeech();

  const [query, setQuery] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const lines = Object.values(songs).reduce((acc, s) => acc + s.linesDone.length, 0);
    const songCount = Object.keys(songs).length;
    const langCount = new Set(words.map((w) => w.lang)).size;
    return [
      { label: "Words learned", value: words.length },
      { label: "Lines covered", value: lines },
      { label: "Songs studied", value: songCount },
      { label: "Languages", value: langCount },
    ];
  }, [words, songs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return words;
    return words.filter(
      (w) =>
        w.word.toLowerCase().includes(q) ||
        w.meaning.toLowerCase().includes(q) ||
        w.songTitle.toLowerCase().includes(q),
    );
  }, [words, query]);

  const detail = words.find((w) => w.id === detailId) ?? null;

  function exportJson() {
    const blob = new Blob([exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lyricingua-progress.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success("Your data has been downloaded.");
  }

  function speakSafe(text: string, lang: string) {
    void speak(text, lang).catch((err) => {
      toast.error(err instanceof Error ? err.message : "Audio failed.");
    });
  }

  if (words.length === 0) {
    return (
      <Card className="mx-auto max-w-lg overflow-hidden">
        <CardContent className="flex flex-col items-center gap-5 p-8 text-center">
          <Image
            src="/empty-state.png"
            alt="A music-note character with a graduation cap holding a blank flashcard"
            width={180}
            height={180}
            priority
          />
          <div>
            <p className="font-display text-xl font-semibold tracking-tight">Your word log is empty</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Study a song and mark its lines learned — the words build up here, on this device only.
            </p>
          </div>
          <Button className="gap-2 rounded-full" onClick={onGoLearn}>
            <Play className="size-4" /> Pick a song
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Your word log</h1>
        <p className="text-sm text-muted-foreground">
          Everything you have learned, stored only on this device.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="overflow-hidden">
            <CardContent className="p-4">
              <p className="font-display text-3xl font-semibold">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search words, meanings or songs..."
            className="h-11 rounded-2xl pl-10"
            aria-label="Search your word log"
          />
        </div>
        <Button variant="outline" className="gap-2 rounded-full" onClick={exportJson}>
          <Download className="size-4" /> Export my data
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" className="gap-2 rounded-full text-destructive hover:text-destructive">
              <Trash2 className="size-4" /> Clear progress
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Clear all learning progress?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes your word log, song progress, AI cards and tutor history from this device. Your
                account stays intact. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep my progress</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() => {
                  resetProgress();
                  setDetailId(null);
                  toast("Progress cleared on this device.");
                }}
              >
                Clear everything
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {/* Table */}
      <div className="scroll-slim max-h-96 overflow-y-auto rounded-2xl border bg-card">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              <TableHead className="min-w-36">Word</TableHead>
              <TableHead>Meaning</TableHead>
              <TableHead className="hidden sm:table-cell">Song</TableHead>
              <TableHead className="hidden md:table-cell">Learned</TableHead>
              <TableHead className="text-right">Seen</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((w) => (
              <TableRow key={w.id} className="cursor-pointer" onClick={() => setDetailId(w.id)}>
                <TableCell className="max-w-40">
                  <span className="block truncate font-medium">{w.word}</span>
                  <span className="block truncate text-xs text-muted-foreground">{w.base}</span>
                </TableCell>
                <TableCell className="max-w-52">
                  <span className="block truncate text-sm text-muted-foreground">{w.meaning}</span>
                </TableCell>
                <TableCell className="hidden max-w-40 sm:table-cell">
                  <span className="block truncate text-sm">{w.songTitle}</span>
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                  {new Date(w.learnedAt).toLocaleDateString()}
                </TableCell>
                <TableCell className="text-right text-sm text-muted-foreground">
                  {w.seen}x
                  {w.again > 0 && (
                    <Badge variant="outline" className="ml-2 font-normal text-destructive">
                      {w.again} to review
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                  Nothing matches &ldquo;{query}&rdquo;.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">Tap any word for details, audio and removal.</p>

      {/* Detail dialog */}
      <Dialog open={detail !== null} onOpenChange={(v) => !v && setDetailId(null)}>
        <DialogContent className="sm:max-w-md">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2 font-display text-2xl">
                  {detail.word}
                  <Badge variant="secondary" className="font-normal">
                    {langName(detail.lang)}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  from &ldquo;{detail.songTitle}&rdquo; — {detail.artist}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2 text-sm">
                  <p>
                    <span className="font-medium">{detail.meaning}</span>
                  </p>
                  {detail.base.toLowerCase() !== detail.word.toLowerCase() && (
                    <p className="text-muted-foreground">dictionary form: {detail.base}</p>
                  )}
                  {detail.note && <p className="italic text-muted-foreground">{detail.note}</p>}
                  <p className="rounded-xl bg-secondary/60 p-3 text-sm">{detail.sourceLine}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary" className="font-normal">
                    seen {detail.seen}x
                  </Badge>
                  <Badge variant="secondary" className="font-normal">
                    known {detail.known}x
                  </Badge>
                  <Badge variant="secondary" className="font-normal">
                    review {detail.again}x
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className="gap-2 rounded-full" onClick={() => speakSafe(detail.word, detail.lang)}>
                    <Volume2 className="size-4" />
                    {isLoading(detail.word) ? "Loading..." : "Pronounce"}
                  </Button>
                  <Button
                    variant="ghost"
                    className="gap-2 rounded-full text-destructive hover:text-destructive"
                    onClick={() => {
                      removeWord(detail.id);
                      setDetailId(null);
                      toast("Removed from your word log.");
                    }}
                  >
                    <Trash2 className="size-4" /> Remove word
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
