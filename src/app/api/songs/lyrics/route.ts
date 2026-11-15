import { NextRequest, NextResponse } from "next/server";
import { getTrack, parseLyrics } from "@/lib/lyrics";

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id || !/^\d+$/.test(id)) {
      return NextResponse.json({ error: "A numeric track id is required." }, { status: 400 });
    }
    const rec = await getTrack(id);
    const lines = parseLyrics(rec);
    if (lines.length === 0) {
      return NextResponse.json(
        { error: "No lyrics are available for this track. Try another version." },
        { status: 404 },
      );
    }
    return NextResponse.json({
      id,
      trackName: rec.trackName ?? "Unknown track",
      artistName: rec.artistName ?? "Unknown artist",
      hasSynced: Boolean(rec.syncedLyrics),
      lines,
    });
  } catch (err) {
    console.error("lyrics error:", err);
    return NextResponse.json(
      { error: "Could not load lyrics for this track. Please try again." },
      { status: 502 },
    );
  }
}
