"use client";

import { motion } from "framer-motion";
import { Loader2, Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { langName } from "@/lib/languages";

export type DeckCard =
  | {
      kind: "word";
      id: string;
      word: string;
      meaning: string;
      note: string;
      sourceLine: string;
      songTitle: string;
      artist: string;
      lang: string;
    }
  | {
      kind: "ai";
      id: string;
      word: string;
      cloze: string;
      full: string;
      translation: string;
      hint: string;
      lang: string;
    };

function HighlightBlank({ text }: { text: string }) {
  const parts = text.split("___");
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && (
            <span className="font-semibold text-primary underline decoration-primary/50 underline-offset-4">
              ___
            </span>
          )}
        </span>
      ))}
    </>
  );
}

function HighlightWord({ text, word }: { text: string; word: string }) {
  const idx = text.toLowerCase().indexOf(word.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="font-semibold text-primary">{text.slice(idx, idx + word.length)}</span>
      {text.slice(idx + word.length)}
    </>
  );
}

interface FlashcardProps {
  card: DeckCard;
  flipped: boolean;
  onFlip: () => void;
  onSpeak: (text: string) => void;
  speaking: boolean;
}

export function Flashcard({ card, flipped, onFlip, onSpeak, speaking }: FlashcardProps) {
  const speakText = card.kind === "word" ? card.word : card.full;
  return (
    <div className="[perspective:1200px]">
      <motion.div
        onClick={onFlip}
        className="relative h-72 w-full cursor-pointer select-none sm:h-80"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: 0.45, ease: "easeInOut" }}
        style={{ transformStyle: "preserve-3d" }}
        role="button"
        aria-label={`Flashcard: ${card.kind === "word" ? card.word : card.cloze}. Activate to flip.`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onFlip();
          }
        }}
      >
        {/* Front */}
        <div
          className="absolute inset-0 grid place-items-center rounded-3xl border bg-card p-6 pt-16 text-center shadow-sm"
          style={{ backfaceVisibility: "hidden" }}
        >
          <Badge variant="secondary" className="absolute left-4 top-4 font-normal">
            {card.kind === "ai" ? "AI cloze" : langName(card.lang)}
          </Badge>
          <Button
            variant="outline"
            size="icon"
            className="absolute right-4 top-4 rounded-full"
            aria-label="Play audio"
            onClick={(e) => {
              e.stopPropagation();
              onSpeak(speakText);
            }}
          >
            {speaking ? <Loader2 className="size-4 animate-spin" /> : <Volume2 className="size-4" />}
          </Button>
          <div className="w-full">
            {card.kind === "word" ? (
              <p className="font-display text-4xl font-medium tracking-tight sm:text-5xl">{card.word}</p>
            ) : (
              <p className="text-2xl font-medium leading-snug sm:text-3xl">
                <HighlightBlank text={card.cloze} />
              </p>
            )}
            <p className="mt-5 text-xs text-muted-foreground">tap the card to flip</p>
          </div>
        </div>

        {/* Back */}
        <div
          className="absolute inset-0 grid place-items-center rounded-3xl border border-primary/25 bg-secondary/60 p-6 text-center shadow-sm"
          style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
        >
          <div className="w-full space-y-3">
            {card.kind === "word" ? (
              <>
                <p className="text-2xl font-semibold leading-snug sm:text-3xl">{card.meaning}</p>
                {card.note && <p className="text-sm italic text-muted-foreground">{card.note}</p>}
                <p className="text-xs text-muted-foreground">
                  from &ldquo;{card.songTitle}&rdquo; — {card.sourceLine}
                </p>
              </>
            ) : (
              <>
                <p className="text-xl font-medium leading-snug sm:text-2xl">
                  <HighlightWord text={card.full} word={card.word} />
                </p>
                <p className="text-sm text-muted-foreground">{card.translation}</p>
                {card.hint && <p className="text-xs italic text-muted-foreground">hint: {card.hint}</p>}
              </>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
