"use client";

import { useEffect, useState } from "react";
import { Music2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/api";
import { setStoreOwner, useAppStore } from "@/lib/store";
import { toast } from "sonner";
import { AppHeader } from "./header";
import { AppFooter } from "./footer";
import { AuthView } from "./auth-view";
import { SetupView } from "./setup-view";
import { LearnView } from "./learn-view";
import { FlashcardsView } from "./flashcards-view";
import { WordLogView } from "./word-log-view";
import { TutorSheet } from "./tutor-sheet";
import type { LearningSession, MainView } from "./types";

function Splash() {
  return (
    <div className="grid min-h-screen place-items-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <span className="grid size-14 animate-pulse place-items-center rounded-2xl bg-primary text-primary-foreground">
          <Music2 className="size-7" />
        </span>
        <p className="font-display text-2xl font-semibold tracking-tight">LyricLingua</p>
        <p className="text-xs text-muted-foreground">tuning up...</p>
      </div>
    </div>
  );
}

export function AppRoot() {
  const [phase, setPhase] = useState<"loading" | "auth" | "app">("loading");
  const [username, setUsername] = useState<string | null>(null);
  const [view, setView] = useState<MainView>("learn");
  const [session, setSession] = useState<LearningSession | null>(null);
  const [currentLine, setCurrentLine] = useState<string | null>(null);
  const [tutorOpen, setTutorOpen] = useState(false);
  const hydrated = useAppStore((s) => s._hydrated);

  // Restore the session cookie, then hydrate the matching local profile.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const me = await api.auth.me();
      if (cancelled) return;
      setStoreOwner(me ?? "guest");
      setUsername(me);
      setPhase(me ? "app" : "auth");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleAuthed(name: string) {
    setStoreOwner(name);
    setUsername(name);
    setPhase("app");
    setView("learn");
    setSession(null);
    setCurrentLine(null);
  }

  function handleGuest() {
    setStoreOwner("guest");
    setUsername(null);
    setPhase("app");
    setView("learn");
    setSession(null);
    setCurrentLine(null);
  }

  async function handleLogout() {
    try {
      await api.auth.logout();
    } catch {
      // ignore network issues — local progress stays either way
    }
    setStoreOwner("guest");
    setUsername(null);
    setPhase("auth");
    setView("learn");
    setSession(null);
    setCurrentLine(null);
    toast("Signed out. Your progress stays saved on this device.");
  }

  function startSession(s: LearningSession) {
    setSession(s);
    setView("learn");
  }

  // Any view or session switch returns the learner to the top of the page.
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo(0, 0);
  }, [view, session]);

  function exitSession() {
    setSession(null);
    setCurrentLine(null);
  }

  /** The run advanced to a new chunk — remember it so view switches resume here. */
  function advanceSession(startIndex: number) {
    setSession((s) => (s ? { ...s, startIndex } : s));
  }

  function finishSession(nextView?: MainView) {
    setSession(null);
    setCurrentLine(null);
    if (nextView) setView(nextView);
  }

  if (phase === "loading" || !hydrated) {
    return <Splash />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AppHeader
        view={view}
        username={username}
        onNav={setView}
        onTutor={() => setTutorOpen(true)}
        onLogout={handleLogout}
        onSignIn={() => setPhase("auth")}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {phase === "auth" ? (
          <AuthView onAuthed={handleAuthed} onGuest={handleGuest} />
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${view}-${session ? "session" : "setup"}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
            >
              {view === "learn" &&
                (session ? (
                  <LearnView
                    key={session.track.id}
                    session={session}
                    onExit={exitSession}
                    onFinish={finishSession}
                    onSessionAdvance={advanceSession}
                    onLineChange={setCurrentLine}
                  />
                ) : (
                  <SetupView onStart={startSession} />
                ))}
              {view === "cards" && <FlashcardsView onGoLearn={() => setView("learn")} />}
              {view === "log" && <WordLogView onGoLearn={() => setView("learn")} />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <AppFooter />

      {phase === "app" && (
        <TutorSheet
          open={tutorOpen}
          onOpenChange={setTutorOpen}
          songTitle={session?.track.trackName ?? null}
          currentLine={currentLine}
        />
      )}
    </div>
  );
}
