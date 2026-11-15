import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { chatJson } from "@/lib/llm";
import { isAiNotConfigured } from "@/lib/zai";

// Vercel serverless: AI calls can take tens of seconds — allow up to the
// Hobby-plan maximum instead of the ~10s default.
export const maxDuration = 60;


const bodySchema = z.object({
  words: z
    .array(z.object({ word: z.string().trim().min(1).max(80), meaning: z.string().trim().max(200) }))
    .min(4)
    .max(25),
  targetLang: z.string().trim().min(2).max(40),
  knownLang: z.string().trim().min(2).max(40),
});

const cardsSchema = z.object({
  cards: z
    .array(
      z.object({
        word: z.string(),
        cloze: z.string(),
        full: z.string(),
        translation: z.string(),
        hint: z.string(),
      }),
    )
    .min(1),
});

function systemPrompt(targetLang: string, knownLang: string): string {
  return [
    "You create practice flashcards for LyricLingua, a song-based language-learning app.",
    `The learner speaks ${knownLang} and is learning ${targetLang}.`,
    "You will receive words they have already met in songs (word + meaning).",
    'For each word write one fill-in-the-blank exercise: "word" (exactly as provided),',
    `"cloze" (a short natural sentence in ${targetLang} where the word is replaced by ___),`,
    '"full" (the complete sentence with the word in place),',
    `"translation" (the sentence translated into ${knownLang}),`,
    'and "hint" (a tiny hint in the known language, under 6 words, that nudges without giving the word away).',
    "Vary the sentence topics and keep grammar simple enough for a beginner.",
    'Return ONLY JSON with the single key "cards", exactly one card per provided word, in order:',
    '{"cards":[{"word":"...","cloze":"...","full":"...","translation":"...","hint":"..."}]}',
    "No markdown fences, no commentary, no extra keys.",
  ].join(" ");
}

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Send 4-25 learned words (word + meaning) plus both languages." },
        { status: 400 },
      );
    }
    const { words, targetLang, knownLang } = parsed.data;

    const userPrompt = JSON.stringify({ words, targetLanguage: targetLang, knownLanguage: knownLang });
    const data = await chatJson(systemPrompt(targetLang, knownLang), userPrompt, (raw) =>
      cardsSchema.parse(raw),
    );

    // No server-side persistence: these are the learner's own words.
    return NextResponse.json({ cards: data.cards });
  } catch (err) {
    console.error("flashcards error:", err);
    if (isAiNotConfigured(err)) {
      return NextResponse.json(
        {
          error:
            "AI cloze cards are not configured on this host (ZAI_BASE_URL + ZAI_API_KEY — see DEPLOY.md, step 6). Your word-log flashcards keep working without it.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Could not generate AI cards. Please try again." },
      { status: 502 },
    );
  }
}
