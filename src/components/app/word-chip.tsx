"use client";

import { Check, Loader2, Plus, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSpeech } from "@/hooks/use-speech";
import type { TranslateWord } from "@/lib/api";
import { cn } from "@/lib/utils";

interface WordChipProps {
  word: TranslateWord;
  lang: string;
  added: boolean;
  onToggle: (word: TranslateWord) => void;
}

export function WordChip({ word, lang, added, onToggle }: WordChipProps) {
  const { speak, isLoading } = useSpeech();

  function pronounce() {
    void speak(word.word, lang).catch(() => undefined);
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "group inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
            added
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border bg-card hover:border-primary/40 hover:bg-accent",
          )}
          aria-label={`Word: ${word.word}`}
        >
          {word.word}
          {added ? (
            <Check className="size-3.5" />
          ) : (
            <Plus className="size-3.5 text-muted-foreground group-hover:text-foreground" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64" align="start">
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold leading-snug">{word.word}</p>
            {word.base && word.base.toLowerCase() !== word.word.toLowerCase() && (
              <p className="text-xs text-muted-foreground">dictionary form: {word.base}</p>
            )}
          </div>
          <p className="text-sm leading-relaxed">{word.meaning}</p>
          {word.note && <p className="text-xs italic leading-relaxed text-muted-foreground">{word.note}</p>}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={pronounce}
              disabled={isLoading(word.word)}
              aria-label={`Pronounce ${word.word}`}
            >
              {isLoading(word.word) ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Volume2 className="size-3.5" />
              )}
              Say it
            </Button>
            <Button
              size="sm"
              variant={added ? "secondary" : "default"}
              className="flex-1 gap-1.5"
              onClick={() => onToggle(word)}
            >
              {added ? (
                <>
                  <Check className="size-3.5" /> In word log
                </>
              ) : (
                <>
                  <Plus className="size-3.5" /> Add to word log
                </>
              )}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
