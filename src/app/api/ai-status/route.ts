import { NextResponse } from "next/server";
import { aiFromEnv, getZAI, isAiNotConfigured } from "@/lib/zai";

// One-line health probe for the AI layer. The client uses it to show a clear
// "AI features are off on this host" hint up front (instead of learners
// discovering it line by line in a lesson).
export async function GET() {
  try {
    await getZAI();
    return NextResponse.json({ configured: true, source: aiFromEnv() ? "env" : "file" });
  } catch (err) {
    if (isAiNotConfigured(err)) {
      return NextResponse.json({ configured: false, source: null });
    }
    // Config exists but the client could not be built for another reason —
    // report it as configured; routes surface real failures themselves.
    return NextResponse.json({ configured: true, source: aiFromEnv() ? "env" : "file" });
  }
}
