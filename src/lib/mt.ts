// Free machine translation — the zero-configuration safety net.
//
// When the AI service is unavailable (no credentials on a fresh Vercel/Netlify
// deploy, or the endpoint is persistently down), lyric lines are still
// translated through MyMemory's free public API, with Google's gtx endpoint as
// a best-effort secondary. No keys, no accounts; anonymous public lyric text
// only — nothing about the learner is attached to these requests.

import { LANGUAGES } from "@/lib/languages";

const UA = "LyricLingua/1.0 (song-based language-learning app)";

// Language names ("Italian") and codes ("it") both arrive from clients.
const BY_NAME = new Map(LANGUAGES.map((l) => [l.name.toLowerCase(), l.code]));
const BY_NATIVE = new Map(LANGUAGES.map((l) => [l.native.toLowerCase(), l.code]));
const BY_CODE = new Set(LANGUAGES.map((l) => l.code));

export function langToCode(nameOrCode: string): string | null {
  const key = nameOrCode.trim().toLowerCase();
  if (BY_CODE.has(key)) return key;
  return BY_NAME.get(key) ?? BY_NATIVE.get(key) ?? null;
}

async function fetchJson<T>(url: string, timeoutMs: number): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** MyMemory free tier. Returns null on quota exhaustion or any failure. */
async function myMemory(text: string, from: string, to: string): Promise<string | null> {
  const params = new URLSearchParams({
    q: text,
    langpair: `${from}|${to}`,
    mt: "1", // machine translation only — skips the crowd memory, which is
    // sometimes polluted on heavily shared IPs.
  });
  // Registering an e-mail lifts the free quota (see DEPLOY.md).
  const email = (process.env.MT_EMAIL ?? "").trim();
  if (email) params.set("de", email);
  const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
  const data = await fetchJson<{
    responseData?: { translatedText?: string };
    responseStatus?: number;
  }>(url, 12000);
  const out = data?.responseData?.translatedText;
  if (!out || typeof out !== "string") return null;
  // The API answers over-quota requests with 200 + a warning inside the text.
  if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID SOURCE|INVALID TARGET/i.test(out)) return null;
  const cleaned = out.trim();
  return cleaned || null;
}

/** Google's gtx endpoint (unofficial; frequently blocked from datacenter IPs —
 *  that's why it is only the secondary). */
async function googleGtx(text: string, from: string, to: string): Promise<string | null> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(from)}&tl=${encodeURIComponent(to)}&dt=t&q=${encodeURIComponent(text)}`;
  const data = await fetchJson<unknown[]>(url, 6000);
  const segments = Array.isArray(data?.[0]) ? data[0] : null;
  if (!segments) return null;
  const parts: string[] = [];
  for (const seg of segments as unknown[]) {
    if (Array.isArray(seg) && typeof seg[0] === "string") parts.push(seg[0]);
  }
  const joined = parts.join("").trim();
  return joined || null;
}

/** Translate one line; null when both engines fail. */
export async function machineTranslate(text: string, fromName: string, toName: string): Promise<string | null> {
  const from = langToCode(fromName);
  const to = langToCode(toName);
  if (!from || !to || from === to || !text.trim()) return null;
  const primary = await myMemory(text, from, to);
  if (primary) return primary;
  return googleGtx(text, from, to);
}

export interface MachineLineResult {
  line: string;
  translation: string;
  romanization: string | null;
  words: [];
  engine: "machine";
}

/** Translate a batch of lines in parallel; entries stay null on failure. */
export async function machineTranslateLines(
  lines: string[],
  fromName: string,
  toName: string,
): Promise<(MachineLineResult | null)[]> {
  return Promise.all(
    lines.map(async (line) => {
      const translation = await machineTranslate(line, fromName, toName);
      return translation ? { line, translation, romanization: null, words: [], engine: "machine" as const } : null;
    }),
  );
}
