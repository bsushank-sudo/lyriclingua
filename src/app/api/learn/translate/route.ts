import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { chatJson } from "@/lib/llm";

const bodySchema = z.object({
  songTitle: z.string().trim().min(1).max(200),
  artist: z.string().trim().max(200).optional().default(""),
  targetLang: z.string().trim().min(2).max(40),
  knownLang: z.string().trim().min(2).max(40),
  lines: z.array(z.string().trim().min(1).max(400)).min(1).max(20),
});

const resultSchema = z.object({
  results: z
    .array(
      z.object({
        line: z.string(),
        translation: z.string(),
        romanization: z.string().nullable().optional(),
        words: z
          .array(
            z.object({
              word: z.string(),
              base: z.string(),
              meaning: z.string(),
              note: z.string(),
            }),
          )
          .max(30),
      }),
    )
    .min(1),
});

function systemPrompt(targetLang: string, knownLang: string): string {
  return [
    "You are the translation engine of LyricLingua, an app that teaches languages through song lyrics.",
    `The learner speaks ${knownLang} and is learning ${targetLang}.`,
    "You will receive song metadata and a list of lyric lines in the target language.",
    'For EVERY line, in the same order, produce: "translation" (a natural, idiomatic translation of the full line into the known language),',
    '"romanization" (for languages not written in the Latin script such as Japanese, Korean or Hindi: the line romanized into Latin script; otherwise null),',
    'and "words": an entry for every meaningful word in the line, in order of appearance, each with:',
    '"word" (exactly as written in the line), "base" (its dictionary or citation form, e.g. infinitive or singular),',
    '"meaning" (a concise gloss in the known language, under 8 words), and "note" (one short grammar or usage hint in the known language).',
    "Skip standalone punctuation; include short function words when they matter for meaning.",
    'CRITICAL: echo each input line EXACTLY as given in the "line" field — same characters, same punctuation, no normalisation.',
    'Return ONLY a JSON object with the single key "results", an array with exactly one item per input line, in order:',
    '{"results":[{"line":"exact input line","translation":"...","romanization":null,"words":[{"word":"...","base":"...","meaning":"...","note":"..."}]}]}',
    "No markdown fences, no commentary, no extra keys.",
  ].join(" ");
}

// --------------------------------------------------------------------------
// Alignment. The AI must echo each line in its "line" field; LLMs sometimes
// normalise unicode (curly apostrophes, dashes, spacing), so matching is
// tried exactly first, then on a canonicalised form. Per-line salvage keeps
// one drifting line from failing the whole batch.
// --------------------------------------------------------------------------

function normLine(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u02BC\u00B4\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function align<T extends { line: string }>(results: T[], lines: string[]): { hit: Map<number, T>; missing: number[] } {
  const byExact = new Map(results.map((r) => [r.line, r]));
  const byNorm = new Map<string, T>();
  for (const r of results) {
    const key = normLine(r.line);
    if (key && !byNorm.has(key)) byNorm.set(key, r);
  }
  const hit = new Map<number, T>();
  const missing: number[] = [];
  lines.forEach((line, i) => {
    const r = byExact.get(line) ?? byNorm.get(normLine(line));
    if (r) hit.set(i, r);
    else missing.push(i);
  });
  return { hit, missing };
}

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const { songTitle, artist, targetLang, knownLang, lines } = parsed.data;

    // Anonymous content cache: keyed by public song content only, never by user.
    // A database hiccup just means we skip the cache — the AI still translates.
    const cacheKey = crypto
      .createHash("sha256")
      .update(JSON.stringify({ songTitle, artist, targetLang, knownLang, lines }))
      .digest("hex");

    if (db) {
      try {
        const cached = await db.translationCache.findUnique({ where: { id: cacheKey } });
        if (cached) {
          const data = JSON.parse(cached.data) as { results: unknown };
          return NextResponse.json({ results: data.results, cached: true });
        }
      } catch (err) {
        console.warn(
          "[lyriclingua] translation cache unavailable — generating fresh translations:",
          err instanceof Error ? err.message : err,
        );
      }
    }

    const userPrompt = JSON.stringify({ song: songTitle, artist, targetLanguage: targetLang, knownLanguage: knownLang, lines });
    // Two corrective retries inside chatJson smooth over transient AI blips.
    const data = await chatJson(systemPrompt(targetLang, knownLang), userPrompt, (raw) => resultSchema.parse(raw), 2);

    let { hit, missing } = align(data.results, lines);

    // Any line that still did not align gets ONE targeted re-translation pass
    // (the usual cause: the model normalised punctuation while echoing).
    if (missing.length > 0) {
      try {
        const retryLines = missing.map((i) => lines[i]);
        const second = await chatJson(
          systemPrompt(targetLang, knownLang),
          JSON.stringify({ song: songTitle, artist, targetLanguage: targetLang, knownLanguage: knownLang, lines: retryLines }),
          (raw) => resultSchema.parse(raw),
        );
        const retryAlign = align(second.results, retryLines);
        retryAlign.hit.forEach((r, j) => hit.set(missing[j], r));
        missing = retryAlign.missing.map((j) => missing[j]);
      } catch {
        // A failed salvage pass keeps whatever already aligned.
      }
    }

    if (hit.size === 0) {
      return NextResponse.json(
        { error: "The translation service hiccuped on this line. It usually recovers within a few seconds — try again." },
        { status: 502 },
      );
    }

    // Only complete alignments are cached, so partials never poison the cache.
    if (missing.length === 0) {
      const aligned = lines.map((_, i) => hit.get(i)!);
      if (db) {
        try {
          await db.translationCache.upsert({
            where: { id: cacheKey },
            create: { id: cacheKey, data: JSON.stringify({ results: aligned }) },
            update: {},
          });
        } catch {
          // Cache writes are best-effort; failures are safely ignored.
        }
      }
      return NextResponse.json({ results: aligned, cached: false });
    }

    // Partial success: serve every line that did translate. The client shows
    // an inline retry for the missing ones.
    const partial = lines.map((_, i) => hit.get(i) ?? null);
    return NextResponse.json({ results: partial, missing, partial: true });
  } catch (err) {
    console.error("translate error:", err);
    return NextResponse.json(
      { error: "The translation service hiccuped on this line. It usually recovers within a few seconds — try again." },
      { status: 502 },
    );
  }
}
