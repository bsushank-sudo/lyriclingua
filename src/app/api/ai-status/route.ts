import { NextResponse } from "next/server";
import { chatBody } from "@/lib/llm";
import { activeAiConfigSource, getZAI, redactSecrets } from "@/lib/zai";

// ---------------------------------------------------------------------------
// Request-time AI diagnostics — answers, with zero secrets exposed:
//
//   env          → which of ZAI_BASE_URL / ZAI_API_KEY / ZAI_MODEL the
//                  runtime can actually see (true/false each)
//   source       → where the active config came from: "env" | "file" | null
//   baseUrlHost  → the host of the base URL (host only, never the full URL
//                  and never the key)
//   testCall     → whether a one-word test completion to the provider
//                  succeeded, with the provider's error message if not
//
// `force-dynamic` keeps Next.js from evaluating/caching this at build time;
// `no-store` keeps both the CDN and the browser from caching the probe.
// ---------------------------------------------------------------------------

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const PROBE_TIMEOUT_MS = 10_000;
const PROBE_PROMPT = "Health check. Reply with exactly the single word: pong";

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export async function GET() {
  // Read configuration fresh — env vars are evaluated at request time.
  const { source, baseUrl } = await activeAiConfigSource();

  const env = {
    ZAI_BASE_URL: Boolean((process.env.ZAI_BASE_URL ?? "").trim()),
    ZAI_API_KEY: Boolean((process.env.ZAI_API_KEY ?? "").trim()),
    ZAI_MODEL: Boolean((process.env.ZAI_MODEL ?? "").trim()),
  };

  // One tiny test call through the exact production path (same client
  // resolver and request-body builder as real lessons), bounded so the
  // probe can never hang the function.
  let testCall: { ok: true } | { ok: false; error: string };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const zai = await getZAI();
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`the test call timed out after ${PROBE_TIMEOUT_MS / 1000}s`)), PROBE_TIMEOUT_MS);
    });
    const completion = (await Promise.race([
      zai.chat.completions.create(
        chatBody([{ role: "user", content: PROBE_PROMPT }]) as Parameters<typeof zai.chat.completions.create>[0],
      ),
      timeout,
    ])) as { choices?: { message?: { content?: string } }[] };
    const content = completion.choices?.[0]?.message?.content ?? "";
    testCall = content.trim()
      ? { ok: true }
      : { ok: false, error: "The provider accepted the request but returned an empty response." };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    testCall = { ok: false, error: redactSecrets(message) };
  } finally {
    if (timer) clearTimeout(timer);
  }

  return NextResponse.json(
    { env, source, baseUrlHost: hostOf(baseUrl), testCall },
    { headers: { "Cache-Control": "no-store" } },
  );
}
