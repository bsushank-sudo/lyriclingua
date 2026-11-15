import { ShieldCheck } from "lucide-react";

export function AppFooter() {
  return (
    <footer className="mt-auto border-t bg-card/50">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
        <p className="flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Your progress never leaves this device. We only store your username.</span>
        </p>
        <p>Lyrics via LRCLIB · Translations by AI · Pronunciation via native voices</p>
      </div>
    </footer>
  );
}
