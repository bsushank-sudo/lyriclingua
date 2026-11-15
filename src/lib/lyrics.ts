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

async function fetchJson<T>(url: string, attempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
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
    } catch (err) {
      lastErr = err;
      // One quick retry smooths over transient network blips / rate limits.
      if (attempt < attempts - 1) await new Promise((r) => setTimeout(r, 700));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("The lyrics service is unreachable.");
}

// --- cache helpers: a database hiccup must never break a lyrics request -----

async function readLyricsCache(id: string): Promise<TrackRecord | null> {
  if (!db) return null;
  try {
    const row = await db.lyricsCache.findUnique({ where: { id } });
    return row ? (JSON.parse(row.data) as TrackRecord) : null;
  } catch (err) {
    console.warn(
      "[lyriclingua] lyrics cache unavailable — serving straight from the lyrics service:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

async function writeLyricsCache(id: string, rec: TrackRecord): Promise<void> {
  if (!db) return;
  try {
    // Anonymous content cache, keyed by public track id only.
    await db.lyricsCache.upsert({ where: { id }, create: { id, data: JSON.stringify(rec) }, update: {} });
  } catch {
    // Cache writes are best-effort; failures are safely ignored.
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

function hasLyrics(rec: TrackRecord): boolean {
  return Boolean((rec.plainLyrics && rec.plainLyrics.trim()) || (rec.syncedLyrics && rec.syncedLyrics.trim()));
}

/**
 * Fetch a track's full record. Tries the id first; if that id is gone (or the
 * record has no lyrics), falls back to searching by track/artist name so a
 * removed id still resolves to usable lyrics.
 */
export async function getTrack(
  id: string,
  fallback?: { trackName?: string; artistName?: string },
): Promise<TrackRecord> {
  const cached = await readLyricsCache(id);
  if (cached && hasLyrics(cached) && !cached.instrumental) return cached;

  let rec: TrackRecord | null = null;
  try {
    rec = await fetchJson<TrackRecord>(`${BASE}/get/${encodeURIComponent(id)}`);
  } catch {
    rec = null; // id may have been removed — try the name-based lookup below
  }

  if ((!rec || !hasLyrics(rec) || rec.instrumental) && fallback?.trackName) {
    try {
      const params = new URLSearchParams({ track_name: fallback.trackName });
      if (fallback.artistName) params.set("artist_name", fallback.artistName);
      const found = await fetchJson<TrackRecord[]>(`${BASE}/search?${params.toString()}`);
      const match = found.find((r) => hasLyrics(r) && !r.instrumental);
      if (match) rec = match;
    } catch {
      // keep whatever the direct lookup returned (possibly nothing)
    }
  }

  if (!rec || !hasLyrics(rec) || rec.instrumental) {
    throw new Error("No lyrics are available for this track. Try another version of the song.");
  }

  await writeLyricsCache(id, rec);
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
