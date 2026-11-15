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

## Step 6 (optional) — Enable the AI-powered lessons

AI line translations, word-by-word breakdowns, the tutor chat, AI flashcards and the basic AI
voice are served through the `z-ai-web-dev-sdk`. To enable them on your host, create a
**`.z-ai-config`** file in the project root:

```json
{
  "baseUrl": "https://your-openai-compatible-endpoint/v1",
  "apiKey": "YOUR_API_KEY",
  "chatId": "",
  "userId": ""
}
```

- On **Vercel/Netlify with Git**: commit the file to your private repo (it is listed in
  `.gitignore` — force-add it with `git add -f .z-ai-config`), or keep it out of Git and use the
  CLI deploy which uploads the folder as-is.
- Without it, the app still fully works for: accounts, song search, lyric lessons with cached
  translations, flashcards from your word log, and pronunciation via browser device voices /
  the per-language cloud voice.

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
requests, and only complete translations are cached. Server-side, transient AI-service errors (timeouts, rate limits, dropped sockets) are retried with backoff before they can ever surface.

**"No version matching ^1.x.y found" / dependency install fails on Netlify or Vercel.**
The bundled `bun.lock` is regenerated against the exact `package.json` in this ZIP (v1.0.1), so `bun install` resolves cleanly. If you change dependency versions yourself, regenerate the lockfile before pushing:
```bash
bun install --lockfile-only   # or plain: bun install
```
then commit `package.json` and `bun.lock` **together**. (An earlier build shipped two typo-ed specifiers — `@radix-ui/react-aspect-ratio ^1.7.1` and `@radix-ui/react-toggle-group ^1.2.10`, which do not exist on npm; this build corrects them to `^1.1.7` / `^1.1.10`.)
