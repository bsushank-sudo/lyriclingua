import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getZAI } from "@/lib/zai";

const VOICES = ["tongtong", "chuichui", "xiaochen", "jam", "kazi", "douji", "luodo"] as const;

const bodySchema = z.object({
  text: z.string().trim().min(1).max(1024),
  voice: z.enum(VOICES).optional().default("kazi"),
  speed: z.number().min(0.5).max(2).optional().default(0.9),
});

// Anonymous in-memory content cache (keyed by text + voice + speed).
const g = globalThis as unknown as { __lyricinguaTts?: Map<string, Uint8Array> };
const cache = (g.__lyricinguaTts ??= new Map<string, Uint8Array>());
const MAX_ENTRIES = 80;

const audioHeaders = (length: number) => ({
  "Content-Type": "audio/wav",
  "Content-Length": String(length),
  "Cache-Control": "no-store",
});

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request. Text must be 1-1024 characters." },
        { status: 400 },
      );
    }
    const { text, voice, speed } = parsed.data;
    const key = `${voice}:${speed}:${text}`;

    const hit = cache.get(key);
    if (hit) {
      return new NextResponse(Buffer.from(hit), { status: 200, headers: audioHeaders(hit.byteLength) });
    }

    const zai = await getZAI();
    const response = await zai.audio.tts.create({
      input: text,
      voice,
      speed,
      response_format: "wav",
      stream: false,
    });
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(new Uint8Array(arrayBuffer));
    if (buffer.byteLength < 512) {
      throw new Error("TTS returned an empty buffer");
    }

    if (cache.size >= MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(key, new Uint8Array(buffer));

    return new NextResponse(buffer, { status: 200, headers: audioHeaders(buffer.byteLength) });
  } catch (err) {
    console.error("tts error:", err);
    return NextResponse.json({ error: "Audio generation failed. Please try again." }, { status: 500 });
  }
}
