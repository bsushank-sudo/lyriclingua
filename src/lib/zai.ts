import ZAI from "z-ai-web-dev-sdk";

// Singleton ZAI instance (the SDK must only ever run on the server).
const g = globalThis as unknown as { __lyricinguaZai?: Awaited<ReturnType<typeof ZAI.create>> };

export async function getZAI() {
  if (!g.__lyricinguaZai) {
    g.__lyricinguaZai = await ZAI.create();
  }
  return g.__lyricinguaZai;
}
