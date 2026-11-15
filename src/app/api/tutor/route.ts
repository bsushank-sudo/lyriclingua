import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { chatText } from "@/lib/llm";
import { isAiNotConfigured } from "@/lib/zai";

// Vercel serverless: AI calls can take tens of seconds — allow up to the
// Hobby-plan maximum instead of the ~10s default.
export const maxDuration = 60;


const bodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(16),
  targetLang: z.string().trim().min(2).max(40),
  knownLang: z.string().trim().min(2).max(40),
  learnedWords: z.array(z.string().trim().min(1).max(80)).max(120).optional().default([]),
  songTitle: z.string().trim().max(200).optional().nullable().default(null),
  currentLine: z.string().trim().max(300).optional().nullable().default(null),
});

function systemPrompt(
  targetLang: string,
  knownLang: string,
  learnedWords: string[],
  songTitle: string | null,
  currentLine: string | null,
): string {
  const parts = [
    `You are the AI tutor inside LyricLingua, an app that teaches languages through song lyrics. The learner speaks ${knownLang} and is learning ${targetLang}.`,
    learnedWords.length > 0
      ? `Words they have already learned: ${learnedWords.slice(0, 120).join(", ")}.`
      : "They have not logged any words yet.",
  ];
  if (songTitle) parts.push(`They are currently studying the song "${songTitle}".`);
  if (currentLine) parts.push(`The lyric line in focus is: "${currentLine}".`);
  parts.push(
    "Rules: answer in the known language; be warm, encouraging and concise (about 120 words maximum);",
    "when you quote target-language words, add a short gloss in parentheses;",
    "prefer examples built from their learned words and the current song;",
    "never use markdown headings; short paragraphs or simple dash lists only.",
  );
  return parts.join(" ");
}

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const { messages, targetLang, knownLang, learnedWords, songTitle, currentLine } = parsed.data;

    const system = systemPrompt(targetLang, knownLang, learnedWords, songTitle, currentLine);
    const trimmed = messages.slice(-12);
    const reply = await chatText(system, trimmed);

    // No server-side persistence of the conversation: it lives in the learner's browser.
    return NextResponse.json({ reply });
  } catch (err) {
    console.error("tutor error:", err);
    if (isAiNotConfigured(err)) {
      return NextResponse.json(
        {
          error:
            "The AI tutor is not configured on this host. Add ZAI_BASE_URL + ZAI_API_KEY (see DEPLOY.md, step 6) to enable it.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "The tutor could not reply. Please try again." }, { status: 502 });
  }
}
