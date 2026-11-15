import { db } from "@/lib/db";

// LRCLIB provides the same synced lyrics catalogs that music platforms show.
const BASE = "https://lrclib.net/api";
const UA = "LyricLingua/1.0 (song-based language-learning app)";

export interface LyricLine {
  timeMs: number | null;
  text: string;
}

export interface TrackRecord {
  id?: number | string;
  trackName?: string;
  artistName?: string;
  albumName?: string | null;
  duration?: number | null;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

async function fetchJson<T>(url: string): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Lyrics API responded with ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface TrackSummary {
  id: string;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number | null;
  hasSynced: boolean;
}

export async function searchTracks(q: string): Promise<TrackSummary[]> {
  const url = `${BASE}/search?q=${encodeURIComponent(q)}`;
  const raw = await fetchJson<TrackRecord[]>(url);
  return raw
    .filter((r) => typeof r.plainLyrics === "string" && r.plainLyrics.trim().length > 0)
    .map((r) => ({
      id: String(r.id ?? ""),
      trackName: r.trackName ?? "Unknown track",
      artistName: r.artistName ?? "Unknown artist",
      albumName: r.albumName ?? null,
      duration: typeof r.duration === "number" ? r.duration : null,
      hasSynced: Boolean(r.syncedLyrics && String(r.syncedLyrics).includes("[")),
    }));
}

export async function getTrack(id: string): Promise<TrackRecord> {
  const cached = await db.lyricsCache.findUnique({ where: { id } });
  if (cached) return JSON.parse(cached.data) as TrackRecord;
  const rec = await fetchJson<TrackRecord>(`${BASE}/get/${encodeURIComponent(id)}`);
  // Anonymous content cache, keyed by public track id only.
  await db.lyricsCache.upsert({
    where: { id },
    create: { id, data: JSON.stringify(rec) },
    update: {},
  });
  return rec;
}

function parseLrcTimestamps(raw: string): { timeMs: number | null; text: string } {
  let rest = raw;
  let timeMs: number | null = null;
  for (;;) {
    const m = rest.match(/^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/);
    if (!m) break;
    const seconds = parseFloat(m[2].replace(":", "."));
    const t = Math.round((parseInt(m[1], 10) * 60 + seconds) * 1000);
    if (timeMs === null) timeMs = t;
    rest = rest.slice(m[0].length);
  }
  return { timeMs, text: rest.trim() };
}

export function parseLyrics(rec: TrackRecord): LyricLine[] {
  const synced = rec.syncedLyrics?.trim();
  if (synced) {
    const lines: LyricLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      const { timeMs, text } = parseLrcTimestamps(raw);
      if (!text) continue;
      lines.push({ timeMs, text });
    }
    if (lines.length > 0) return lines;
  }
  const plain = rec.plainLyrics?.trim();
  if (plain) {
    return plain
      .split(/\r?\n/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text) => ({ timeMs: null, text }));
  }
  return [];
}
