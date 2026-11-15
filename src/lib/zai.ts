import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ZAI from "z-ai-web-dev-sdk";

// ---------------------------------------------------------------------------
// AI service resolution, in strict order:
//
//   1. ZAI_BASE_URL + ZAI_API_KEY environment variables (optional
//      ZAI_CHAT_ID / ZAI_USER_ID) — the PaaS path (Vercel / Netlify).
//      Explicit operator configuration always wins over any config file.
//   2. A `.z-ai-config` file (project root / home / /etc) — the SDK's native
//      path, used by the dev sandbox and self-hosters.
//   3. Neither → AiNotConfiguredError; routes degrade gracefully.
//
// Everything is resolved lazily at request time. Env vars are re-read on
// every call until a client is successfully built — nothing is captured at
// build time, and only *successful* clients are cached (a warm lambda never
// remembers a "not configured" state from earlier requests).
//
// ZAI_MODEL is intentionally NOT part of this file: it is read per request in
// llm.ts (chatBody) so a model change applies without rebuilding the client.
// ---------------------------------------------------------------------------

type ZaiInstance = Awaited<ReturnType<typeof ZAI.create>>;
type ZaiConfig = { baseUrl: string; apiKey: string; chatId?: string; userId?: string };

const g = globalThis as unknown as {
  __lyricinguaZai?: ZaiInstance;
  __lyricinguaZaiFromEnv?: boolean;
  __lyricinguaSecrets?: string[];
};

/** Thrown when neither env credentials nor a config file exist. Routes use
 *  `isAiNotConfigured` to degrade gracefully instead of showing a raw error. */
export class AiNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiNotConfiguredError";
  }
}

export function isAiNotConfigured(err: unknown): boolean {
  return err instanceof AiNotConfiguredError;
}

/** Reads ZAI_BASE_URL / ZAI_API_KEY (+ optional chat/user ids) at call time. */
export function envAiConfig(): ZaiConfig | null {
  const baseUrl = (process.env.ZAI_BASE_URL ?? "").trim();
  const apiKey = (process.env.ZAI_API_KEY ?? "").trim();
  if (!baseUrl || !apiKey) return null;
  return {
    baseUrl,
    apiKey,
    chatId: (process.env.ZAI_CHAT_ID ?? "").trim() || undefined,
    userId: (process.env.ZAI_USER_ID ?? "").trim() || undefined,
  };
}

/** True when the active AI client was built from environment variables. */
export function aiFromEnv(): boolean {
  return g.__lyricinguaZaiFromEnv === true;
}

// -- secret redaction -------------------------------------------------------

function rememberSecret(value?: string) {
  const v = (value ?? "").trim();
  if (v.length >= 8) g.__lyricinguaSecrets = [...(g.__lyricinguaSecrets ?? []), v];
}

/** Strips anything that looks like a credential from an error message, so
 *  diagnostics can surface provider errors without ever leaking secrets. */
export function redactSecrets(message: string): string {
  let out = message ?? "";
  for (const secret of g.__lyricinguaSecrets ?? []) {
    if (secret) out = out.split(secret).join("«redacted»");
  }
  return out.replace(/(Bearer\s+)\S+/gi, "$1«redacted»");
}

// -- file-based config (SDK native path) ------------------------------------

async function fileAiConfig(): Promise<ZaiConfig | null> {
  const candidates = [
    path.join(process.cwd(), ".z-ai-config"),
    path.join(os.homedir(), ".z-ai-config"),
    "/etc/.z-ai-config",
  ];
  for (const filePath of candidates) {
    try {
      const config = JSON.parse(await fs.readFile(filePath, "utf-8")) as ZaiConfig;
      if (config.baseUrl && config.apiKey) return config;
    } catch {
      // Missing or invalid — try the next location.
    }
  }
  return null;
}

/** Where the active configuration comes from, plus its base URL (host only —
 *  the key is never exposed). Mirrors getZAI's precedence: env vars first,
 *  then the config file. Read fresh at every call. */
export async function activeAiConfigSource(): Promise<{ source: "env" | "file" | null; baseUrl: string | null }> {
  const env = envAiConfig();
  if (env) return { source: "env", baseUrl: env.baseUrl };
  const file = await fileAiConfig();
  if (file) {
    rememberSecret(file.apiKey);
    return { source: "file", baseUrl: file.baseUrl };
  }
  return { source: null, baseUrl: null };
}

// -- lean client for env-configured hosts -----------------------------------
//
// The SDK's own client force-injects a non-standard `thinking:
// {type:"disabled"}` field into every request body. The built-in sandbox
// endpoint understands it, but strict OpenAI-compatible providers (OpenAI,
// Groq, …) reject unknown fields with a 400 — which silently disabled AI
// lessons on hosts whose env vars were perfectly set. This client sends
// exactly the body llm.ts builds, adds a request timeout (ZAI_TIMEOUT_MS,
// default 15s — the SDK has none, so a hung endpoint otherwise burns the
// whole serverless function) and raises descriptive, credential-free errors.

function requestTimeoutMs(): number {
  const raw = Number.parseInt((process.env.ZAI_TIMEOUT_MS ?? "").trim(), 10);
  return Number.isFinite(raw) && raw >= 1000 && raw <= 120000 ? raw : 15000;
}

function providerHeaders(config: ZaiConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
    "X-Z-AI-From": "Z",
  };
  if (config.chatId) headers["X-Chat-Id"] = config.chatId;
  if (config.userId) headers["X-User-Id"] = config.userId;
  return headers;
}

async function providerFetch(config: ZaiConfig, suffix: string, body: unknown): Promise<Response> {
  const url = `${config.baseUrl.replace(/\/+$/, "")}${suffix}`;
  const timeoutMs = requestTimeoutMs();
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(timeoutMs);
  } catch {
    // Very old runtimes without AbortSignal.timeout — proceed without it.
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: providerHeaders(config),
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(`The AI provider timed out after ${timeoutMs}ms (ZAI_TIMEOUT_MS adjusts this)`);
    }
    const cause = (err as { cause?: { message?: string } })?.cause?.message;
    throw new Error(
      `The AI provider could not be reached (${err instanceof Error ? err.message : String(err)}${cause ? `: ${cause}` : ""}). ` +
        "Check ZAI_BASE_URL — the host must be reachable, and the URL should include the version path, e.g. https://api.openai.com/v1",
    );
  }

  if (!response.ok) {
    const text = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`The AI provider responded with HTTP ${response.status}: ${text || "(empty body)"}`);
  }
  return response;
}

function envZaiClient(config: ZaiConfig): ZaiInstance {
  return {
    chat: {
      completions: {
        // OpenAI-compatible JSON response: { choices: [{ message: { content } }] }
        create: async (body: Record<string, unknown>) =>
          (await providerFetch(config, "/chat/completions", body)).json(),
      },
    },
    audio: {
      tts: {
        // Returns the raw fetch Response so callers can read bytes from it.
        create: async (body: Record<string, unknown>) => providerFetch(config, "/audio/tts", body),
      },
    },
  } as unknown as ZaiInstance;
}

// -- the resolver -----------------------------------------------------------

export async function getZAI(): Promise<ZaiInstance> {
  if (g.__lyricinguaZai) return g.__lyricinguaZai;

  // 1. Environment variables — the Vercel/Netlify path. Explicit operator
  //    configuration wins over any (possibly stale) config file.
  const env = envAiConfig();
  if (env) {
    rememberSecret(env.apiKey);
    g.__lyricinguaZai = envZaiClient(env);
    g.__lyricinguaZaiFromEnv = true;
    return g.__lyricinguaZai;
  }

  // 2. File-based config — the sandbox / self-hosted path, handled by the
  //    SDK itself (it knows about every field a local config may carry).
  try {
    g.__lyricinguaZai = await ZAI.create();
    g.__lyricinguaZaiFromEnv = false;
    return g.__lyricinguaZai;
  } catch {
    // No (valid) config file — fall through.
  }

  throw new AiNotConfiguredError(
    "AI features are not configured on this host. Set ZAI_BASE_URL and ZAI_API_KEY (see DEPLOY.md, step 6) — meanwhile line translations automatically fall back to the free machine translator.",
  );
}
