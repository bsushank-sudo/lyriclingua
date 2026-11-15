"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Check, Layers, Play, RotateCcw, Shuffle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Flashcard, type DeckCard } from "./flashcard";
import { api } from "@/lib/api";
import { langName } from "@/lib/languages";
import { useAppStore } from "@/lib/store";
import { useSpeech } from "@/hooks/use-speech";
import { toast } from "sonner";

interface FlashcardsViewProps {
  onGoLearn: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function FlashcardsView({ onGoLearn }: FlashcardsViewProps) {
  const words = useAppStore((s) => s.words);
  const aiCards = useAppStore((s) => s.aiCards);
  const addAiCards = useAppStore((s) => s.addAiCards);
  const gradeWord = useAppStore((s) => s.gradeWord);
  const targetLang = useAppStore((s) => s.targetLang);
  const knownLang = useAppStore((s) => s.knownLang);
  const { speak, isLoading } = useSpeech();

  const [langFilter, setLangFilter] = useState<string>("all");
  const [songFilter, setSongFilter] = useState<string>("all");
  const [includeAi, setIncludeAi] = useState(true);
  const [deckKey, setDeckKey] = useState(0);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [round, setRound] = useState({ known: 0, again: 0 });
  const [generating, setGenerating] = useState(false);

  const langs = useMemo(() => Array.from(new Set(words.map((w) => w.lang))), [words]);
  const songOptions = useMemo(() => {
    const m = new Map<string, { title: string; artist: string }>();
    for (const w of words) {
      if (langFilter === "all" || w.lang === langFilter) m.set(w.songId, { title: w.songTitle, artist: w.artist });
    }
    return Array.from(m.entries());
  }, [words, langFilter]);

  const deck = useMemo<DeckCard[]>(() => {
    void deckKey; // reshuffle trigger
    const wordCards: DeckCard[] = words
      .filter((w) => (langFilter === "all" || w.lang === langFilter) && (songFilter === "all" || w.songId === songFilter))
      .map((w) => ({
        kind: "word" as const,
        id: w.id,
        word: w.word,
        meaning: w.meaning,
        note: w.note,
        sourceLine: w.sourceLine,
        songTitle: w.songTitle,
        artist: w.artist,
        lang: w.lang,
      }));
    const ai: DeckCard[] = includeAi
      ? aiCards
          .filter((c) => langFilter === "all" || c.lang === langFilter)
          .map((c) => ({
            kind: "ai" as const,
            id: c.id,
            word: c.word,
            cloze: c.cloze,
            full: c.full,
            translation: c.translation,
            hint: c.hint,
            lang: c.lang,
          }))
      : [];
    return shuffle([...wordCards, ...ai]);
  }, [words, aiCards, langFilter, songFilter, includeAi, deckKey]);

  // Reset the round whenever the deck changes
  useEffect(() => {
    setIdx(0);
    setFlipped(false);
    setRound({ known: 0, again: 0 });
  }, [langFilter, songFilter, includeAi, deckKey]);

  const card = deck[idx] as DeckCard | undefined;
  const done = deck.length > 0 && idx >= deck.length;

  function grade(kind: "known" | "again") {
    if (!card) return;
    setRound((r) => ({ ...r, [kind]: r[kind] + 1 }));
    if (card.kind === "word") gradeWord(card.id, kind);
    setFlipped(false);
    setIdx((i) => i + 1);
  }

  function restart(reshuffle: boolean) {
    setIdx(0);
    setFlipped(false);
    setRound({ known: 0, again: 0 });
    if (reshuffle) setDeckKey((k) => k + 1);
  }

  async function generateAi() {
    const targetWords = words.filter((w) => w.lang === targetLang);
    const pool = (targetWords.length >= 4 ? targetWords : words)
      .slice()
      .sort((a, b) => b.learnedAt - a.learnedAt)
      .slice(0, 25);
    setGenerating(true);
    try {
      const res = await api.ai.flashcards({
        words: pool.map((w) => ({ word: w.word, meaning: w.meaning })),
        targetLang: langName(targetLang),
        knownLang: langName(knownLang),
      });
      const added = addAiCards(
        res.cards.map((c) => ({
          ...c,
          id: `ai:${targetLang}:${c.word.toLowerCase()}:${c.full.slice(0, 24)}`,
          lang: targetLang,
          createdAt: Date.now(),
        })),
      );
      setIncludeAi(true);
      toast.success(added > 0 ? `${added} AI practice cards ready.` : "Those AI cards are already in your deck.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate AI cards.");
    } finally {
      setGenerating(false);
    }
  }

  function speakSafe(text: string, lang: string) {
    void speak(text, lang).catch((err) => {
      toast.error(err instanceof Error ? err.message : "Audio failed.");
    });
  }

  if (words.length === 0 && aiCards.length === 0) {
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
            <p className="font-display text-xl font-semibold tracking-tight">No flashcards yet</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Learn words from a song first — every word you mark learned lands here automatically, on this device.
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
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Flashcards</h1>
        <p className="text-sm text-muted-foreground">
          Built from your {words.length} logged words{aiCards.length > 0 ? ` and ${aiCards.length} AI cards` : ""}.
        </p>
      </div>

      {/* Controls */}
      <Card className="overflow-hidden">
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-4 p-4">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Language</Label>
            <Select value={langFilter} onValueChange={(v) => { setLangFilter(v); setSongFilter("all"); }}>
              <SelectTrigger className="w-36 rounded-full bg-background" aria-label="Filter cards by language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All languages</SelectItem>
                {langs.map((c) => (
                  <SelectItem key={c} value={c}>
                    {langName(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Song</Label>
            <Select value={songFilter} onValueChange={setSongFilter}>
              <SelectTrigger className="w-40 rounded-full bg-background" aria-label="Filter cards by song">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All songs</SelectItem>
                {songOptions.map(([id, s]) => (
                  <SelectItem key={id} value={id}>
                    {s.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="include-ai" className="text-xs text-muted-foreground">
              AI cloze cards
            </Label>
            <div className="flex items-center gap-2">
              <Switch id="include-ai" checked={includeAi} onCheckedChange={setIncludeAi} disabled={aiCards.length === 0} />
              <span className="text-xs text-muted-foreground">
                {aiCards.length > 0 ? `${aiCards.length} available` : "none yet"}
              </span>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button variant="ghost" className="gap-2 rounded-full" onClick={() => restart(true)}>
              <Shuffle className="size-4" /> Shuffle
            </Button>
            <Button
              variant="outline"
              className="gap-2 rounded-full"
              onClick={() => void generateAi()}
              disabled={generating || words.length < 4}
            >
              <Sparkles className="size-4" />
              {generating ? "Writing cards..." : "Generate AI cards"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {words.length < 4 && (
        <p className="text-center text-xs text-muted-foreground">
          Learn at least 4 words to unlock AI-generated fill-in-the-blank cards.
        </p>
      )}

      {/* Deck */}
      {deck.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          No cards match these filters. Adjust the language or song filter, or shuffle in everything.
        </p>
      ) : done ? (
        <Card className="overflow-hidden">
          <CardContent className="flex flex-col items-center gap-5 p-10 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
              <Check className="size-6" />
            </span>
            <div className="space-y-1">
              <p className="font-display text-2xl font-semibold tracking-tight">Round complete</p>
              <p className="text-sm text-muted-foreground">
                {round.known} known · {round.again} to review again
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button className="gap-2 rounded-full" onClick={() => restart(false)}>
                <RotateCcw className="size-4" /> Run the same deck
              </Button>
              <Button variant="outline" className="gap-2 rounded-full" onClick={() => restart(true)}>
                <Shuffle className="size-4" /> Shuffle and restart
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div>
            <Progress value={(idx / deck.length) * 100} className="h-1.5" aria-label="Deck progress" />
            <p className="mt-1.5 text-right text-xs text-muted-foreground">
              Card {Math.min(idx + 1, deck.length)} of {deck.length}
            </p>
          </div>

          {card && (
            <Flashcard
              card={card}
              flipped={flipped}
              onFlip={() => setFlipped((f) => !f)}
              onSpeak={(text) => speakSafe(text, card.lang)}
              speaking={isLoading(card.kind === "word" ? card.word : card.full)}
            />
          )}

          <div className="flex items-center justify-center gap-4">
            <Button variant="outline" className="gap-2 rounded-full px-6" onClick={() => grade("again")}>
              <RotateCcw className="size-4" /> Review again
            </Button>
            <Button className="gap-2 rounded-full px-8" onClick={() => grade("known")}>
              <Check className="size-4" /> I knew it
            </Button>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <Layers className="size-3.5" /> Tap a card to flip it. Grading updates your on-device log.
          </p>
        </>
      )}
    </div>
  );
}
