import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyPassword, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";

const credentials = z.object({
  username: z.string().trim().toLowerCase().min(1).max(24),
  password: z.string().min(1).max(100),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = credentials.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 400 });
    }
    const { username, password } = parsed.data;

    if (!db) {
      return NextResponse.json(
        {
          error:
            "Accounts are unavailable on this host (DATABASE_URL is not configured). You can still use the app without an account.",
        },
        { status: 503 },
      );
    }

    const user = await db.user.findUnique({ where: { username } });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    const token = await createSessionToken(user.id);
    const res = NextResponse.json({ username: user.username });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  } catch (err) {
    console.error("login error:", err);
    return NextResponse.json({ error: "Could not sign in. Please try again." }, { status: 500 });
  }
}
