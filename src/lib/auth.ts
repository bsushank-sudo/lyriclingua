import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";

export const SESSION_COOKIE = "ll_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

// Used only when no database is reachable: sessions still work, they just
// won't survive a server restart. Progress lives in the browser anyway.
let ephemeralSecret: string | null = null;

async function getSecret(): Promise<string> {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (!db) {
    if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32).toString("hex");
    return ephemeralSecret;
  }
  try {
    const row = await db.keyValue.findUnique({ where: { key: "auth_secret" } });
    if (row) return row.value;
    const secret = crypto.randomBytes(32).toString("hex");
    await db.keyValue.create({ data: { key: "auth_secret", value: secret } });
    return secret;
  } catch (err) {
    console.warn(
      "[lyriclingua] auth secret store unavailable — using an ephemeral in-memory secret:",
      err instanceof Error ? err.message : err,
    );
    if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32).toString("hex");
    return ephemeralSecret;
  }
}

export async function createSessionToken(userId: string): Promise<string> {
  const secret = await getSecret();
  const exp = Date.now() + SESSION_MAX_AGE * 1000;
  const payload = `${userId}.${exp}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export async function getUserIdFromRequest(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  if (!userId || !expStr || !sig) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  const secret = await getSecret();
  const expected = crypto.createHmac("sha256", secret).update(`${userId}.${expStr}`).digest("hex");
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return userId;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE,
    // Set Secure on hosted HTTPS deployments (local dev stays plain http).
    secure: process.env.NODE_ENV === "production",
  };
}
