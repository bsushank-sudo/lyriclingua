import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUserIdFromRequest } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    // Without a database there are simply no accounts — the app continues
    // in guest mode rather than erroring out.
    if (!db) return NextResponse.json({ username: null }, { status: 401 });
    const userId = await getUserIdFromRequest(req);
    if (!userId) return NextResponse.json({ username: null }, { status: 401 });
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    if (!user) return NextResponse.json({ username: null }, { status: 401 });
    return NextResponse.json({ username: user.username });
  } catch {
    return NextResponse.json({ username: null }, { status: 401 });
  }
}
