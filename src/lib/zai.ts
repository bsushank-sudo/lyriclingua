import ZAI from "z-ai-web-dev-sdk";

// The SDK resolves its config from `.z-ai-config` files (project / home / /etc).
// That works in the development sandbox and self-hosted setups, but PaaS hosts
// like Vercel/Netlify only inject environment variables — the file lookup fails
// and every AI route 500s. So: try the file first, then build the client from
// ZAI_BASE_URL + ZAI_API_KEY env vars (any OpenAI-compatible endpoint).

type ZaiInstance = Awaited<ReturnType<typeof ZAI.create>>;
type ZaiConfig = { baseUrl: string; apiKey: string; chatId?: string; userId?: string };

const g = globalThis as unknown as {
  __lyricinguaZai?: ZaiInstance;
  __lyricinguaZaiFromEnv?: boolean;
};

/** Thrown when neither a config file nor env credentials exist. Routes use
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

export async function getZAI(): Promise<ZaiInstance> {
  if (g.__lyricinguaZai) return g.__lyricinguaZai;

  // 1. File-based config — the sandbox and self-hosted path.
  try {
    g.__lyricinguaZai = await ZAI.create();
    g.__lyricinguaZaiFromEnv = false;
    return g.__lyricinguaZai;
  } catch {
    // No (valid) config file — fall through to env vars.
  }

  // 2. Environment variables — the Vercel/Netlify path.
  const env = envAiConfig();
  if (env) {
    // The constructor is private in the typings (compile-time only) but
    // callable at runtime; passing the config directly is the documented
    // shape used by `ZAI.create` itself.
    const Ctor = ZAI as unknown as new (config: ZaiConfig) => ZaiInstance;
    g.__lyricinguaZai = new Ctor(env);
    g.__lyricinguaZaiFromEnv = true;
    return g.__lyricinguaZai;
  }

  throw new AiNotConfiguredError(
    "AI features are not configured on this host. Set ZAI_BASE_URL and ZAI_API_KEY (see DEPLOY.md, step 6) — meanwhile line translations automatically fall back to the free machine translator.",
  );
}
