import { aiFromEnv, getZAI } from "@/lib/zai";

export type ChatMessage = { role: "user" | "assistant"; content: string };

// ---------------------------------------------------------------------------
// Transient-error resilience. The AI service occasionally times out, rate
// limits or drops a socket mid-request. Those blips self-heal within a
// second or two, so a short retry loop turns a user-facing "hiccup" screen
// into an invisible recovery. Non-transient errors (bad request, auth) fail
// fast with their original message.
// ---------------------------------------------------------------------------

const TRANSIENT =
  /timeout|timed?\s?out|aborted|abort|429|rate.?limit|econn|network|socket|hung up|reset|50[0234]|service unavailable|overloaded|temporar|eempt/i;

function isTransient(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return TRANSIENT.test(msg);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Zai = Awaited<ReturnType<typeof getZAI>>;

/**
 * Request body for a chat completion.
 *
 * - The sandbox's built-in endpoint understands the `thinking` toggle, so it
 *   is sent whenever the client is file-configured.
 * - When configured through env vars (Vercel/Netlify + a bring-your-own
 *   OpenAI-compatible endpoint), unknown fields are best omitted, and an
 *   explicit `ZAI_MODEL` (if the operator set one) is passed through.
 *
 * Exported so `/api/ai-status` can build the exact production-shaped probe
 * request (same model / thinking logic) for its diagnostic test call.
 */
export function chatBody(messages: ChatMessage[]): Record<string, unknown> {
  const body: Record<string, unknown> = {
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  };
  const model = (process.env.ZAI_MODEL ?? "").trim();
  if (model) body.model = model;
  else if (!aiFromEnv()) body.thinking = { type: "disabled" };
  return body;
}

/**
 * One chat completion with up to 3 attempts. Empty replies are always
 * retried; thrown errors only when they look transient.
 */
async function completionsWithRetry(zai: Zai, messages: ChatMessage[]): Promise<string> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) await sleep(400 * attempt);
    try {
      const completion = await zai.chat.completions.create(
        chatBody(messages) as Parameters<typeof zai.chat.completions.create>[0],
      );
      const content = completion.choices[0]?.message?.content ?? "";
      if (content.trim()) return content;
      lastError = new Error("The AI returned an empty response");
      continue; // an empty reply is always worth another attempt
    } catch (err) {
      lastError = err;
      if (!isTransient(err)) throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The AI service is unavailable");
}

/** Plain-text completion (server-side only). */
export async function chatText(systemPrompt: string, messages: ChatMessage[]): Promise<string> {
  const zai = await getZAI();
  const content = await completionsWithRetry(zai, [{ role: "assistant", content: systemPrompt }, ...messages]);
  return content.trim();
}

function stripFences(text: string): string {
  return text
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

/**
 * JSON completion with schema validation.
 *
 * Two independent safety nets:
 *  1. `completionsWithRetry` absorbs transient service blips (timeouts, 429s,
 *     dropped sockets) before they ever reach the caller.
 *  2. A corrective conversation retry: if the reply parses to invalid JSON
 *     or fails the schema, the model is shown its mistake and asked to
 *     answer again — malformed output usually fixes itself in one pass.
 */
export async function chatJson<T>(
  systemPrompt: string,
  userPrompt: string,
  parse: (data: unknown) => T,
  retries = 2,
): Promise<T> {
  const zai = await getZAI();
  const convo: ChatMessage[] = [{ role: "user", content: userPrompt }];

  for (let attempt = 0; attempt <= retries; attempt++) {
    const raw = stripFences(
      await completionsWithRetry(zai, [{ role: "assistant", content: systemPrompt }, ...convo]),
    );
    try {
      return parse(JSON.parse(raw));
    } catch {
      if (attempt === retries) {
        throw new Error("The AI response could not be parsed. Please try again in a moment.");
      }
      convo.push({ role: "assistant", content: raw.slice(0, 500) });
      convo.push({
        role: "user",
        content:
          "That reply was not valid JSON matching the required schema. Answer again with ONLY the corrected JSON object. No markdown fences, no commentary, no extra keys.",
      });
    }
  }
  throw new Error("unreachable");
}
