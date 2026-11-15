import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

// Cloud native pronunciation: proxies a per-language TTS engine so every
// language is read with its own phonology (Italian "ci" as "chi", "gli" as
// the Italian glide, correct Japanese kana, etc.). Anonymous content cache
// keyed by language+text only.

const bodySchema = z.object({
  text: z.string().trim().min(1).max(1024),
  lang: z.enum(["en", "it", "es", "fr", "de", "pt", "ja", "ko", "hi"]),
});

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const g = globalThis as unknown as { __llNativeTts?: Map<string, Uint8Array> };
const cache = (g.__llNativeTts ??= new Map<string, Uint8Array>());
const MAX_CACHE = 150;

function chunkText(text: string, max = 280): string[] {
  const t = text.trim();
  if (t.length <= max) return [t];
  const words = t.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length > max) {
      if (cur) out.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function fetchChunk(chunk: string, lang: string, idx: number, total: number): Promise<Uint8Array> {
  const params = new URLSearchParams({
    ie: "UTF-8",
    client: "tw-ob",
    tl: lang,
    q: chunk,
    total: String(total),
    idx: String(idx),
    textlen: String(chunk.length),
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`https://translate.google.com/translate_tts?${params.toString()}`, {
      headers: {
        "User-Agent": UA,
        Referer: "https://translate.google.com/",
        Accept: "audio/mpeg,audio/*;q=0.9,*/*;q=0.8",
      },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`upstream responded ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("audio")) throw new Error("upstream did not return audio");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength < 256) throw new Error("upstream returned empty audio");
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

const audioResponse = (data: Uint8Array) =>
  new NextResponse(Buffer.from(data), {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Content-Length": String(data.byteLength),
      "Cache-Control": "no-store",
    },
  });

export async function POST(req: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Send text (1-1024 chars) and a supported language code." },
        { status: 400 },
      );
    }
    const { text, lang } = parsed.data;
    const key = `${lang}:${text}`;

    const hit = cache.get(key);
    if (hit) return audioResponse(hit);

    const chunks = chunkText(text);
    const parts: Uint8Array[] = [];
    for (let i = 0; i < chunks.length; i++) {
      parts.push(await fetchChunk(chunks[i], lang, i, chunks.length));
    }
    const totalLen = parts.reduce((a, p) => a + p.byteLength, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const p of parts) {
      merged.set(p, offset);
      offset += p.byteLength;
    }

    if (cache.size >= MAX_CACHE) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(key, merged);

    return audioResponse(merged);
  } catch (err) {
    console.error("native tts error:", err);
    return NextResponse.json({ error: "Native cloud voice unavailable right now." }, { status: 502 });
  }
}
