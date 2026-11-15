# LyricLingua

Learn languages through the songs you love — one lyric line at a time.

Pick the language you speak and the language you're learning, search any song, choose how many
lines to study per session (1, 2, 4, 8 or the whole song), and LyricLingua turns each line into a
micro-lesson:

- the line in the original language, with a natural translation you can reveal or hide
- audio playback of the line (native device voices, per-language cloud voices, or a basic AI voice)
- every word explained — tap any word for its meaning, grammar note and dictionary form
- the AI tutor chat for questions while you study

## Songs are books on your shelf

A song you start stays on **Your song shelf** like a book you're reading:

- study 1 line (or more) at a time — when the session's lines are done, **Mark as done & next lines**
  keeps the session rolling until every line of the song is learned
- pause anytime and go back to the homepage — the song stays on the shelf exactly where you left it
- start another song whenever you like; unfinished songs keep waiting
- finished songs are marked **Completed — reread anytime**, and you can reread them from line 1

## Word log, flashcards and AI cards

Every word you mark learned lands in your **word log** (with the song and line it came from) and
becomes a **flashcard**. Grade yourself while studying; with 4+ words you can also generate
AI fill-in-the-blank practice cards.

## Privacy model

- All learning progress (shelf, lines learned, words, flashcards, tutor history) lives in the
  **browser's localStorage** on your device. The server never sees any of it.
- The optional account stores **only a username and a hashed password** — no email, no tracking.
- The database (Neon Postgres) holds only: user credentials, anonymous lyric/translation caches,
  and the session-signing secret.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui · Prisma + Neon Postgres ·
Zustand (local-first store) · Framer Motion · lyrics via [LRCLIB](https://lrclib.net) ·
AI translations/pronunciations via z-ai-web-dev-sdk.

---

## Run it locally

```bash
# 1. Install dependencies
npm install            # or: bun install

# 2. Configure the database
cp .env.example .env
#    edit .env and set DATABASE_URL to your Neon connection string
#    (a local Postgres URL works too)

# 3. Initialize the configured database, then start
npm run db:push
npm run dev
```

Open http://localhost:3000, optionally copy `.z-ai-config.example` to `.z-ai-config` with your
AI credentials to enable the AI-powered lessons, and start learning.

## Deploy it

`npm run build` generates the Prisma client and compiles the application without
connecting to or changing the database. Database-backed features require a configured
`DATABASE_URL` and an initialized schema; run `npm run db:push` separately against the
intended database before using those features.

See **[DEPLOY.md](./DEPLOY.md)** for the step-by-step guide to host LyricLingua on **Vercel** or
**Netlify** with a free **Neon** Postgres database.

## Architecture

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** — the compact map of how the app is built
(client, server, database, data flows and the song-as-book progress model).
