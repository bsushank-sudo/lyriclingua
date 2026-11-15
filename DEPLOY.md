# Deploying LyricLingua (Netlify / Vercel + Neon)

This guide gets your LyricLingua instance live in about 10 minutes.
Vercel is the smoothest path; Netlify works with their Next.js runtime as well.

## What you need

| Thing | Where | Notes |
|---|---|---|
| This folder (`lyriclingua/`) | unzipped locally | or pushed to a GitHub repo |
| A Neon database | https://neon.com (free tier is fine) | username + password login |
| (optional) AI credentials | any OpenAI-compatible endpoint | powers AI lessons — see step 6 |

---

## Step 1 — Create the Neon database

1. Sign up / log in at **https://neon.com** (username + password, no credit card needed).
2. Create a project (e.g. `lyriclingua`). Neon asks you to create a **table** — you can skip that.
3. Open **Project dashboard → Connection string** and choose the **Pooled connection** tab.
   The pooled URL looks like:
   ```
   postgresql://USER:PASSWORD@ep-cool-name-pooler-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```
   It contains **`-pooler`** and ends with **`sslmode=require`** — that is the one to use with
   serverless hosts (Vercel/Netlify). Copy it somewhere safe.

> The app creates its tables automatically during the first build (`prisma db push` runs in the
> build script), so you do not need to create anything in the Neon console.

## Step 2 — Set up the folder

No build-time secrets are required except the database URL.

```bash
# optional, local preview:
cp .env.example .env        # then paste your Neon pooled URL into DATABASE_URL
```

## Step 3 — Deploy on Vercel (recommended)

1. Push this folder to a GitHub repository (Vercel deploys from Git), **or** use the Vercel CLI:
   ```bash
   npm i -g vercel
   vercel            # from inside the lyriclingua/ folder
   ```
2. In the Vercel project: **Settings → Environment Variables → Add**:
   - `DATABASE_URL` = your Neon pooled connection string
3. Deploy (or redeploy). The build command in `package.json` already runs
   `prisma generate && prisma db push && next build`, which:
   - generates the Prisma client for Neon Postgres,
   - creates the tables in your Neon database on the first build,
   - builds the Next.js app.
4. Open your `*.vercel.app` URL — sign up with a username + password and start learning.

## Step 4 — Deploy on Netlify

1. Push the folder to GitHub and **"Add new site → Import an existing project"** in Netlify,
   or drag-and-drop the folder from the Netlify dashboard (**Deploy manually**).
2. `netlify.toml` is already included:
   ```toml
   [build]
     command = "npm run build"
     publish = ".next"
   ```
   Netlify detects Next.js and installs its Next.js runtime automatically.
3. **Site configuration → Environment variables**: add
   - `DATABASE_URL` = your Neon pooled connection string
4. Deploy. The first build creates the tables in Neon; later builds are no-ops.

> If Netlify's runtime shows an incompatibility warning with your Next.js version, prefer Vercel
> (made by the Next.js team) — everything else is identical.

## Step 5 — Verify

- Open the site: the auth screen appears first — create a username + password account
  (or continue without one; progress then lives in that browser only).
- Search a song (e.g. *Bella ciao*), start a 1-line session, mark it learned and confirm the
  **Mark as done & next line / Go to homepage** flow.
- Check Neon → **Tables**: `User`, `KeyValue`, `LyricsCache`, `TranslationCache` exist.

## Step 6 — Enable the AI-powered lessons (recommended, ~2 minutes)

The AI service powers **word-by-word breakdowns, the tutor chat, AI cloze flashcards and
idiomatic translations**. Without it the app still runs: lyric lines fall back to a free
machine translator (translation only — no word breakdown, no tutor, no AI cards), and the
home screen shows an "AI lessons are off on this host" hint. On PaaS hosts, configure it
with **environment variables** (no file needed):

**Vercel** → Settings → Environment Variables, then redeploy:

| Variable | Value |
|---|---|
| `ZAI_BASE_URL` | e.g. `https://api.groq.com/openai/v1` (Groq) |
| `ZAI_API_KEY` | the API key from that provider |
| `ZAI_MODEL` | the model name, e.g. `llama-3.3-70b-versatile` |

**Netlify** → Site configuration → Environment variables — same three variables.

**Verify it took effect:** after redeploying, open `https://your-app.vercel.app/api/ai-status`
— a tiny, secret-free diagnostic route. It reports, read live at request time (never cached,
never evaluated at build time): whether the runtime sees `ZAI_BASE_URL` / `ZAI_API_KEY` /
`ZAI_MODEL` (true/false each), the host of the resolved base URL (host only — keys are never
returned), and whether a one-word test call to your provider succeeded, with the provider's
own error message if it failed. If that page says everything is fine, lessons are fully
AI-powered; if not, its output tells you exactly which variable is missing or what the
provider rejected.

Any **OpenAI-compatible chat endpoint** works. Good options:

- **Groq** (https://console.groq.com) — generous free tier, fast; e.g. model `llama-3.3-70b-versatile`.
- **OpenRouter** (https://openrouter.ai) — has free models; base URL `https://openrouter.ai/api/v1`.
- **OpenAI** (https://platform.openai.com) — base URL `https://api.openai.com/v1`, e.g. model `gpt-4o-mini`.
- **Z.ai public API** (https://z.ai) — base URL `https://api.z.ai/api/paas/v4`.

Notes:
- `ZAI_MODEL` is required by most providers (the sandbox's built-in endpoint doesn't need
  one, which is why the preview works without it).
- Prefer a cheap/quick model — translations are short, structured JSON tasks.
- `ZAI_BASE_URL` must include the version path — the app appends `/chat/completions` to it.
  `https://api.openai.com/v1` ✓ — `https://api.openai.com` ✗.
- Optional `ZAI_TIMEOUT_MS` (default `15000`) bounds each provider call; the AI routes also
  declare Vercel's maximum function duration so long batches aren't cut off early.
- Self-hosting instead? Create a `.z-ai-config` file in the project root with
  `{"baseUrl": "...", "apiKey": "...", "chatId": "", "userId": ""}` — the app picks it up
  automatically (see `.z-ai-config.example`).
- Optional booster for the zero-config fallback mode: `MT_EMAIL=you@example.com` lifts the
  free machine translator's daily quota (MyMemory).

**What works with no AI configured at all:** accounts, song search, synced lyrics,
line translations via the free machine translator, pronunciation (browser device voices +
the per-language cloud voice), your song shelf, the word log and word-log flashcards.

## Notes

- **Privacy**: nothing about learners is stored server-side except the username + hashed
  password. Progress, words and flashcards stay in each learner's browser (localStorage).
- **Costs**: Neon's free tier and Vercel/Netlify's free hobby tiers are enough for personal use.
- **Custom domain**: attach it in Vercel/Netlify settings; HTTPS is automatic.

---

## Troubleshooting

**"Lyrics could not be loaded" / lyrics fail while search works.**
The lyrics request reads a cache in your database before calling the lyrics service. If Neon's free tier suspended the compute (it sleeps after inactivity), the first database connection can time out and — in older versions — that broke the route. This build is resilient: the cache is best-effort, lyrics load straight from the lyrics service, and you'll see a **Retry** card in the app. To make wake-ups gentler, add `&connect_timeout=15` to your Neon URL (see `.env.example`) and redeploy.

**Accounts say "unavailable (DATABASE_URL is not configured)".**
The env var isn't set for the *runtime* (or the build never ran `prisma db push`). Set `DATABASE_URL` in Vercel/Netlify environment variables and redeploy — the first build creates the tables. Meanwhile the app keeps working in guest mode; progress never leaves the browser.

**A specific song won't load lyrics.**
Some versions in the lyrics library have no lyric text (instrumentals, live cuts). Pick another version of the song in the results list — the app already retries once and falls back to a title/artist lookup automatically.

**"The translation service hiccuped on this line."**
That's a transient AI blip on one line, and this build treats it as self-healing: the request
is retried automatically (with backoff) up to twice in the background — it usually recovers
within a few seconds without you doing anything. A "Try again" button remains for immediate
manual retry. The server also re-aligns drifted responses (e.g. the AI echoing curly
apostrophes instead of straight ones) and salvages partial batches instead of failing whole
requests, and only complete translations are cached. Server-side, transient AI-service errors
(timeouts, rate limits, dropped sockets) are retried with backoff before they can ever surface.

**"AI env vars are set but the app still says word-by-word breakdown is off."**
Three things conspired here, all fixed in v1.0.3: (1) an older build force-sent a
non-standard `thinking` field that strict OpenAI-compatible providers (OpenAI, Groq, …)
reject with a 400 — the app now sends only standard fields to env-configured providers;
(2) environment variables now take precedence over everything else and are re-read at
request time, never baked at build time; (3) each provider call is bounded by
`ZAI_TIMEOUT_MS` (15s default) instead of hanging until the platform kills the function.
To see which case you're in, open `/api/ai-status` — its `testCall.error` carries the
provider's actual response (HTTP status + message, secrets redacted). Common fixes:
include the version path in `ZAI_BASE_URL` (e.g. `https://api.groq.com/openai/v1`), use
a `ZAI_MODEL` your key allows, and redeploy after any environment change.

**Translations work but there's no word-by-word breakdown / an "AI lessons are off" hint.**
The AI service isn't configured on that host. Lines are being translated by the built-in free
machine translator (translation only). Set `ZAI_BASE_URL`, `ZAI_API_KEY` and `ZAI_MODEL` —
see step 6 — and redeploy; the full experience unlocks instantly (old machine translations
are never cached, so they upgrade automatically). If the variables ARE already set, open
`/api/ai-status`: the AI layer is reachable but failing (bad key, wrong model, unreachable
host), and its `testCall.error` says which.

**"Translation is not available on this host..." (hard error).**
The AI service is not configured AND the free machine translator couldn't be reached (its
public endpoints are quota-limited or blocked from some datacenter IPs). Configure the AI
service (step 6) — that's the reliable path. As an optional booster for the fallback mode,
`MT_EMAIL` raises the machine translator's daily quota.
