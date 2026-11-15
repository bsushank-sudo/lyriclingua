"use client";

import { type ElementType } from "react";
import { BookOpen, Layers, LogOut, MessageCircle, Moon, Music2, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { MainView } from "./types";

const NAV: { view: MainView; label: string; icon: ElementType }[] = [
  { view: "learn", label: "Learn", icon: Music2 },
  { view: "cards", label: "Flashcards", icon: Layers },
  { view: "log", label: "Word log", icon: BookOpen },
];

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon className="size-4 hidden dark:block" />
      <Sun className="size-4 dark:hidden" />
    </Button>
  );
}

interface AppHeaderProps {
  view: MainView;
  username: string | null;
  onNav: (view: MainView) => void;
  onTutor: () => void;
  onLogout: () => void;
  onSignIn: () => void;
}

export function AppHeader({ view, username, onNav, onTutor, onLogout, onSignIn }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-2 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onNav("learn")}
          className="mr-1 flex items-center gap-2.5 rounded-xl outline-ring"
          aria-label="LyricLingua home"
        >
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Music2 className="size-5" />
          </span>
          <span className="hidden font-display text-xl font-semibold tracking-tight sm:inline">
            LyricLingua
          </span>
        </button>

        <nav className="ml-2 flex items-center gap-1" aria-label="Primary">
          {NAV.map((item) => (
            <button
              key={item.view}
              type="button"
              onClick={() => onNav(item.view)}
              aria-current={view === item.view ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition-colors",
                view === item.view
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="size-4" />
              <span className="hidden md:inline">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={onTutor} className="gap-2">
            <MessageCircle className="size-4" />
            <span className="hidden sm:inline">Tutor</span>
          </Button>
          <ThemeToggle />
          {username ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2 rounded-full">
                  <span className="grid size-6 place-items-center rounded-full bg-secondary text-xs font-semibold uppercase text-secondary-foreground">
                    {username.slice(0, 1)}
                  </span>
                  <span className="hidden max-w-28 truncate text-sm font-medium sm:inline">{username}</span>
                  <UserRound className="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="text-sm font-medium">{username}</div>
                  <div className="text-xs text-muted-foreground">Progress stored on this device only</div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onLogout}
                  className="gap-2 text-destructive focus:text-destructive"
                >
                  <LogOut className="size-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button size="sm" onClick={onSignIn} className="rounded-full">
              Sign in
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
