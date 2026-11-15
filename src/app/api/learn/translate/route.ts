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
    'Return ONLY a JSON object with the single key "results", an array with exactly one item per input line, in order:',
    '{"results":[{"line":"exact input line","translation":"...","romanization":null,"words":[{"word":"...","base":"...","meaning":"...","note":"..."}]}]}',
    "No markdown fences, no commentary, no extra keys.",
  ].join(" ");
}

/** Align results to the requested lines (dedupe chorus repeats, tolerate order drift). */
function align<T extends { line: string }>(results: T[], lines: string[]): T[] | null {
  const byLine = new Map(results.map((r) => [r.line, r]));
  const out: T[] = [];
  for (const line of lines) {
    const hit = byLine.get(line) ?? results.find((r) => r.line.trim() === line.trim());
    if (!hit) return null;
    out.push(hit);
  }
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const { songTitle, artist, targetLang, knownLang, lines } = parsed.data;

    // Anonymous content cache: keyed by public song content only, never by user.
    const cacheKey = crypto
      .createHash("sha256")
      .update(JSON.stringify({ songTitle, artist, targetLang, knownLang, lines }))
      .digest("hex");

    const cached = await db.translationCache.findUnique({ where: { id: cacheKey } });
    if (cached) {
      const data = JSON.parse(cached.data) as { results: unknown };
      return NextResponse.json({ results: data.results, cached: true });
    }

    const userPrompt = JSON.stringify({ song: songTitle, artist, targetLanguage: targetLang, knownLanguage: knownLang, lines });
    const data = await chatJson(systemPrompt(targetLang, knownLang), userPrompt, (raw) => resultSchema.parse(raw));

    const aligned = align(data.results, lines);
    if (!aligned) {
      return NextResponse.json(
        { error: "The translation came back incomplete. Please try again in a moment." },
        { status: 502 },
      );
    }

    await db.translationCache.upsert({
      where: { id: cacheKey },
      create: { id: cacheKey, data: JSON.stringify({ results: aligned }) },
      update: {},
    });

    return NextResponse.json({ results: aligned, cached: false });
  } catch (err) {
    console.error("translate error:", err);
    return NextResponse.json(
      { error: "The translation service failed. Please try again." },
      { status: 502 },
    );
  }
}
