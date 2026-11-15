"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Send, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { langName } from "@/lib/languages";
import { useAppStore, type TutorMsg } from "@/lib/store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const SUGGESTIONS = [
  "Quiz me on the words I have learned",
  "Give me a trick to remember my newest words",
  "How do I use songs to improve my listening?",
];

interface TutorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  songTitle: string | null;
  currentLine: string | null;
}

export function TutorSheet({ open, onOpenChange, songTitle, currentLine }: TutorSheetProps) {
  const targetLang = useAppStore((s) => s.targetLang);
  const knownLang = useAppStore((s) => s.knownLang);
  const words = useAppStore((s) => s.words);
  const messages = useAppStore((s) => s.tutorMessages);
  const setMessages = useAppStore((s) => s.setTutorMessages);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, sending, open]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || sending) return;
    const history: TutorMsg[] = [...messages, { role: "user", content, at: Date.now() }];
    setMessages(history);
    setInput("");
    setSending(true);
    try {
      const res = await api.ai.tutor({
        messages: history.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        targetLang: langName(targetLang),
        knownLang: langName(knownLang),
        learnedWords: words.map((w) => w.word).slice(0, 120),
        songTitle,
        currentLine,
      });
      setMessages([...history, { role: "assistant", content: res.reply, at: Date.now() }]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The tutor could not reply.");
    } finally {
      setSending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b p-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" /> AI Tutor
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="font-normal">
              learning {langName(targetLang)}
            </Badge>
            <Badge variant="secondary" className="font-normal">
              knows {langName(knownLang)}
            </Badge>
            <span className="text-xs">· aware of your {words.length} logged words</span>
          </SheetDescription>
        </SheetHeader>

        <div ref={scrollRef} className="scroll-slim min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 && (
            <div className="space-y-3 pt-8">
              <p className="text-center text-sm text-muted-foreground">
                Ask anything about {langName(targetLang)} — grammar, lyrics, memory tricks.
              </p>
              <div className="flex flex-col gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="rounded-xl border bg-card px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/40 hover:bg-accent"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div
              key={i}
              className={cn(
                "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed",
                m.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "border bg-card",
              )}
            >
              {m.content}
            </div>
          ))}

          {sending && (
            <div className="flex w-fit items-center gap-1.5 rounded-2xl border bg-card px-3.5 py-3">
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:120ms]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:240ms]" />
            </div>
          )}
        </div>

        <form onSubmit={onSubmit} className="flex items-center gap-2 border-t p-3">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${langName(targetLang)}...`}
            maxLength={2000}
            className="rounded-full"
          />
          <Button
            type="submit"
            size="icon"
            className="shrink-0 rounded-full"
            disabled={!input.trim() || sending}
            aria-label="Send message"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
