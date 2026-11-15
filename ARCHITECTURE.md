# LyricLingua — Architecture

Learn languages through song lyrics, one line at a time. A Next.js 16 app you host on
**Vercel or Netlify** with **Neon Postgres** as the database.

Three design rules:

1. **Local-first** — all learning progress lives in the browser (localStorage), never on the server.
2. **A song is a book** — start it, pause it, switch to another, reread it; it stays on your shelf
   until every line is learned.
3. **The server is a stateless content + auth layer** — accounts and anonymous caches only.

## 1. System at a glance

```
┌──────────────────────────── Browser (each learner) ────────────────────────────┐
│  Next.js client SPA — one route (src/app/page.tsx → AppRoot)                    │
│  views: auth · setup (song search + Your song shelf) · learn (session)          │
│         · flashcards · word log · AI tutor sheet                                 │
│                                                                                 │
│  Zustand store, persisted → localStorage "lyriclingua:<username>"               │
│  (song shelf · linesDone · word log · flashcards · AI cards · settings)          │
│  useSpeech: device / cloud / AI pronunciation engines                           │
└──────────────┬─────────────────────────────────────────────────────────────────┘
               │  fetch — same-origin /api/* (all relative paths)
┌──────────────▼────────────── Next.js server (route handlers) ──────────────────┐
│  /api/auth/*        register · login · logout · me   (scrypt + signed cookie)  │
│  /api/songs/search  LRCLIB track search                                         │
│  /api/songs/lyrics  LRCLIB lyrics → LyricsCache                                  │
│  /api/learn/translate  AI line translations + word breakdowns → TranslationCache │
│  /api/tts/native    per-language cloud voice · /api/tts basic AI voice           │
│  /api/tutor         AI tutor chat · /api/flashcards AI cloze cards               │
│  /api/ai-status     request-time AI diagnostics (env · host · one-word test call)│
└──────────────┬─────────────────────────────────────────────────────────────────┘
               │  Prisma (pooled connection string)
┌──────────────▼──────────────────── Neon Postgres ─────────────────────────────┐
│  User (username, scrypt passwordHash) · KeyValue (session secret)               │
│  LyricsCache · TranslationCache — anonymous, keyed by public song content,      │
│  never by user identity. ⚠ No learning progress is ever written here.           │
└─────────────────────────────────────────────────────────────────────────────────┘
```

## 2. The song-as-book model (client store)

`SongProgress = { linesDone: number[], total, completedAt?, … }`

- **startSong** → a track lands on “Your song shelf” the moment a session opens.
- **recordLine** → each line you *Mark as learned* is appended (idempotent).
- Session rhythm: pick **1 / 2 / 4 / 8 lines or the whole song** → study each line
  (reveal translation, play audio, tap any word) → when the session’s lines are done,
  an interstitial offers **“Mark as done & next lines”** (session keeps rolling) or
  **“Go to homepage”** (pause). Repeat until `linesDone` covers the song.
- **Pause** = simply leaving; `resumeStart()` reopens at the first unlearned line.
- **completeSong** → stamped with `completedAt`; **restartSong** → reread from line 1.

Words tapped as *learned* become `WordEntry { word, base, meaning, note, sourceLine }`
in the word log → the flashcard deck (flip, audio, self-grading) → optionally
AI-generated cloze cards. Everything is exportable as JSON / clearable in-app.

## 3. Data flow of one session

1. **Search** → `/api/songs/search` → LRCLIB (public lyric library, no key needed).
2. **Open track** → `/api/songs/lyrics` → synced lines from LRCLIB, cached in Neon.
3. **Start session** → `/api/learn/translate` translates the next N lines: each returns
   translation + per-word entries (dictionary form, meaning, grammar note) — cached in
   `TranslationCache` so replays are instant and cheap.
4. **Tap a word** → popover straight from the cached result; “Add to word log” files it.
5. **Mark as done** → `linesDone` grows, line words enter the log → next lines or home.
6. **Review** → flashcards view builds a deck from the log; AI cards on demand.

## 4. Privacy model — what lives where

| Data | Where |
|---|---|
| Song shelf, lines learned, word log, flashcards, tutor history, settings | browser localStorage (per username) |
| Account | Neon: username + scrypt hash only (no email, no tracking) |
| Lyrics / translations | Neon: anonymous content caches keyed by song content |
| Audio | generated on demand, played client-side, never stored |

## 5. Deployment

- **Vercel (recommended) or Netlify** — `netlify.toml` included; both run
  `npm run build` = `prisma generate && prisma db push && next build`, so Neon tables
  are created automatically on first build.
- **Neon** — free project, copy the **pooled** connection string into `DATABASE_URL`
  (Vercel/Netlify env var). Append `&connect_timeout=15`: Neon's free tier suspends
  idle compute, and the longer timeout makes database wake-ups gentle instead of
  fatal. See `DEPLOY.md` in this zip for the 10-minute walkthrough.
- **AI features** (translations, word breakdowns, tutor, AI cards, AI voice) use
  `z-ai-web-dev-sdk` on the server; optionally add a `.z-ai-config` with your own
  OpenAI-compatible credentials. Without it the app still fully works using cached
  translations and browser/cloud voices.

## 5b. Resilience — degraded modes never break the lesson

| Failure | Behaviour |
|---|---|
| Neon unreachable / `DATABASE_URL` missing | lyrics fetched straight from the lyrics service (cache skipped), AI translations still generated (just uncached), accounts report "unavailable" — app continues in guest mode |
| Track id vanished from the lyrics library | automatic title/artist fallback lookup finds another version of the same song |
| Lyrics service briefly busy / rate-limited | one automatic retry, then an inline **Retry** card in the app (never a dead end) |
| AI translation blips on a line | server re-aligns drifted echoes (unicode/punctuation) and salvages partial batches; transient service errors retried with backoff server-side; client auto-retries twice more before showing a manual **Try again** |
| AI service not configured (fresh PaaS deploy: no `.z-ai-config`, no `ZAI_*` env vars) | line translations transparently fall back to a free machine translator (MyMemory primary, Google secondary) — translation-only, `words: []`, machine results never cached so they upgrade automatically once `ZAI_BASE_URL`/`ZAI_API_KEY`/`ZAI_MODEL` are set; tutor and AI cloze cards answer with a clear setup hint; an amber banner on the home screen explains the state |
| Both the AI service and the free machine translators unreachable | a single honest error with the exact setup steps; auto/manual retry remains available |

Rationale: the database only ever holds accounts + anonymous caches — never learning
progress — so no server-side failure can lose data or block a study session.

## 6. Key files

```
src/app/page.tsx                 the one route → AppRoot
src/components/app/              app-root · setup-view (search+shelf) · learn-view (session)
                                 · flashcards-view · word-log-view · tutor-sheet · word-chip
src/lib/store.ts                 Zustand local-first store (song-as-book, word log)
src/lib/api.ts                   typed fetch client for all /api routes
src/hooks/use-speech.ts           pronunciation engine chooser (device/cloud/AI)
src/app/api/…                    route handlers listed in §1
prisma/schema.prisma             User · KeyValue · LyricsCache · TranslationCache
```

Stack: Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 + shadcn/ui · Zustand ·
Framer Motion · Prisma + Neon · lyrics via LRCLIB · AI via z-ai-web-dev-sdk.
