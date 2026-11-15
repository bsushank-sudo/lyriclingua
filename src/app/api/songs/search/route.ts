import { NextRequest, NextResponse } from "next/server";
import { searchTracks } from "@/lib/lyrics";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q.length < 2) return NextResponse.json({ tracks: [] });
    const tracks = await searchTracks(q);
    return NextResponse.json({ tracks: tracks.slice(0, 20) });
  } catch (err) {
    console.error("song search error:", err);
    return NextResponse.json(
      { error: "The lyrics search service is unreachable right now. Please try again." },
      { status: 502 },
    );
  }
}
