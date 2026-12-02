/**
 * Server-side LLM proxy for the WizFrame workbench (`/api/architect/status`, `/api/architect/stream`).
 *
 * The API key comes from server environment variables (`GENUI_LLM_API_KEY`, set in `.env` /
 * `.env.local` locally or in the Vercel project settings) and never reaches the browser.
 * The same Web-standard handlers serve the Vite dev and preview servers (vite.config.ts) and
 * the Vercel functions in `api/architect/`.
 *
 * A deployed proxy spends the owner's key for every visitor, so requests are bounded: body
 * size, message count, server-chosen model, output-token cap, same-origin check, and a
 * per-IP request limit (per server instance; add a spend limit on the key as well).
 */

export const DEFAULT_LLM_BASE_URL = "https://api.aitklabs.in/v1";
export const DEFAULT_LLM_MODEL = "auto:fast";
export const MAX_PROXY_BODY_BYTES = 512 * 1024;
const MAX_MESSAGES = 8;
const DEFAULT_MAX_TOKENS = 4096;
const MIN_MAX_TOKENS = 256;
const HARD_MAX_TOKENS = 16_384;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const DEFAULT_RATE_LIMIT = 20;
const MAX_TRACKED_CLIENTS = 5_000;
const ALLOWED_ROLES = new Set(["system", "user", "assistant"]);

export interface ArchitectProxyConfig {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  /** Output-token ceiling; requests asking for more are clamped. */
  readonly maxTokens: number;
  /** Requests per client IP per 10 minutes (0 disables the limit). */
  readonly rateLimit: number;
  /** Extra origins allowed to call the stream endpoint (the request's own host is always allowed). */
  readonly allowedOrigins: readonly string[];
  /** True when a key is set or the base URL is a local server (e.g. Ollama). */
  readonly configured: boolean;
}

type EnvLike = Readonly<Record<string, string | undefined>>;

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

function readInteger(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value) : fallback;
}

/** Reads the proxy settings from environment variables. */
export function readArchitectProxyConfig(
  env: EnvLike,
  overrides: Partial<Pick<ArchitectProxyConfig, "rateLimit">> = {},
): ArchitectProxyConfig {
  const apiKey = (env.GENUI_LLM_API_KEY ?? "").trim();
  const baseUrl = ((env.GENUI_LLM_BASE_URL ?? "").trim() || DEFAULT_LLM_BASE_URL).replace(/\/+$/, "");
  const model = (env.GENUI_LLM_MODEL ?? "").trim() || DEFAULT_LLM_MODEL;
  const maxTokens = Math.max(
    MIN_MAX_TOKENS,
    Math.min(HARD_MAX_TOKENS, readInteger(env.GENUI_LLM_MAX_TOKENS, DEFAULT_MAX_TOKENS)),
  );
  const rateLimit = overrides.rateLimit ?? Math.max(0, readInteger(env.GENUI_LLM_RATE_LIMIT, DEFAULT_RATE_LIMIT));
  const allowedOrigins = (env.GENUI_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  // A placeholder copied from .env.example is not a key.
  const hasKey = apiKey.length > 0 && !/replace[_-]with/i.test(apiKey);
  return {
    apiKey: hasKey ? apiKey : "",
    baseUrl,
    model,
    maxTokens,
    rateLimit,
    allowedOrigins,
    configured: hasKey || isLocalhostUrl(baseUrl),
  };
}

function json(status: number, payload: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
  });
}

/** `GET /api/architect/status`: whether the server can stream, and which model it uses. Never returns the key. */
export function handleArchitectStatus(request: Request, config: ArchitectProxyConfig): Response {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return json(405, { code: "METHOD_NOT_ALLOWED", error: "Use GET." }, { Allow: "GET, HEAD" });
  }
  let provider = "";
  try {
    provider = new URL(config.baseUrl).host;
  } catch {
    provider = "";
  }
  return json(200, { proxyConfigured: config.configured, defaultModel: config.model, provider });
}

function requestHost(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.toLowerCase();
  const host = request.headers.get("host")?.trim();
  if (host) return host.toLowerCase();
  try {
    return new URL(request.url).host.toLowerCase();
  } catch {
    return "";
  }
}

/** Browsers always send Origin on POST; reject calls made from other websites. */
function isAllowedOrigin(request: Request, config: ArchitectProxyConfig): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, "");
  if (config.allowedOrigins.includes(normalized)) return true;
  try {
    return new URL(normalized).host.toLowerCase() === requestHost(request);
  } catch {
    return false;
  }
}

function clientId(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

interface RateWindow {
  count: number;
  start: number;
}

const rateWindows = new Map<string, RateWindow>();

/** Fixed-window limiter kept in memory; returns seconds to wait, or 0 when allowed. */
function takeRateLimitSlot(id: string, limit: number, now = Date.now()): number {
  if (limit <= 0) return 0;
  let window = rateWindows.get(id);
  if (!window || now - window.start >= RATE_LIMIT_WINDOW_MS) {
    if (rateWindows.size >= MAX_TRACKED_CLIENTS) {
      for (const [key, value] of rateWindows) {
        if (now - value.start >= RATE_LIMIT_WINDOW_MS) rateWindows.delete(key);
      }
      if (rateWindows.size >= MAX_TRACKED_CLIENTS) rateWindows.clear();
    }
    window = { count: 0, start: now };
    rateWindows.set(id, window);
  }
  if (window.count >= limit) {
    return Math.max(1, Math.ceil((window.start + RATE_LIMIT_WINDOW_MS - now) / 1000));
  }
  window.count += 1;
  return 0;
}

/** Test hook: clears the in-memory rate-limit windows. */
export function resetArchitectRateLimits(): void {
  rateWindows.clear();
}

interface ChatMessage {
  readonly role: string;
  readonly content: string;
}

function readMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) return null;
  const messages: ChatMessage[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const { role, content } = item as Record<string, unknown>;
    if (typeof role !== "string" || !ALLOWED_ROLES.has(role) || typeof content !== "string" || content.length === 0) {
      return null;
    }
    messages.push({ role, content });
  }
  return messages;
}

/**
 * `POST /api/architect/stream`: forwards `{ messages, temperature?, max_tokens? }` to the
 * configured OpenAI-compatible endpoint and streams the SSE response back unchanged.
 * The model always comes from the server config.
 */
export async function handleArchitectStream(request: Request, config: ArchitectProxyConfig): Promise<Response> {
  if (request.method !== "POST") {
    return json(405, { code: "METHOD_NOT_ALLOWED", error: "Use POST." }, { Allow: "POST" });
  }
  if (!config.configured) {
    return json(503, {
      code: "LLM_NOT_CONFIGURED",
      error: "The server has no LLM key. Set GENUI_LLM_API_KEY in .env (local) or in the hosting environment variables.",
    });
  }
  if (!isAllowedOrigin(request, config)) {
    return json(403, { code: "ORIGIN_NOT_ALLOWED", error: "Requests from this origin are not allowed." });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    return json(415, { code: "UNSUPPORTED_MEDIA_TYPE", error: "Send a JSON body." });
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PROXY_BODY_BYTES) {
    return json(413, { code: "PAYLOAD_TOO_LARGE", error: `Request body exceeds ${MAX_PROXY_BODY_BYTES} bytes.` });
  }

  const waitSeconds = takeRateLimitSlot(clientId(request), config.rateLimit);
  if (waitSeconds > 0) {
    return json(
      429,
      { code: "RATE_LIMITED", error: `Too many generation requests. Try again in ${waitSeconds} seconds.` },
      { "Retry-After": String(waitSeconds) },
    );
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return json(400, { code: "INVALID_BODY", error: "Could not read the request body." });
  }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_PROXY_BODY_BYTES) {
    return json(413, { code: "PAYLOAD_TOO_LARGE", error: `Request body exceeds ${MAX_PROXY_BODY_BYTES} bytes.` });
  }

  let parsed: Record<string, unknown>;
  try {
    const candidate = JSON.parse(rawBody) as unknown;
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      return json(400, { code: "INVALID_BODY", error: "Expected a JSON object body." });
    }
    parsed = candidate as Record<string, unknown>;
  } catch {
    return json(400, { code: "INVALID_JSON", error: "Request body is not valid JSON." });
  }

  const messages = readMessages(parsed.messages);
  if (!messages) {
    return json(400, {
      code: "INVALID_MESSAGES",
      error: `messages must be 1-${MAX_MESSAGES} items of { role: system|user|assistant, content: string }.`,
    });
  }
  const temperature =
    typeof parsed.temperature === "number" && Number.isFinite(parsed.temperature)
      ? Math.max(0, Math.min(2, parsed.temperature))
      : 0.2;
  const requestedTokens =
    typeof parsed.max_tokens === "number" && Number.isFinite(parsed.max_tokens)
      ? Math.round(parsed.max_tokens)
      : config.maxTokens;
  const maxTokens = Math.max(MIN_MAX_TOKENS, Math.min(config.maxTokens, requestedTokens));

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  let upstream: Response;
  try {
    upstream = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({ model: config.model, messages, stream: true, temperature, max_tokens: maxTokens }),
      signal: request.signal,
    });
  } catch (err) {
    const aborted = request.signal.aborted;
    return json(aborted ? 499 : 502, {
      code: aborted ? "CLIENT_ABORTED" : "UPSTREAM_NETWORK_ERROR",
      error: err instanceof Error ? err.message : "The LLM request failed.",
    });
  }

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => "");
    return json(upstream.status >= 400 ? upstream.status : 502, {
      code: "UPSTREAM_ERROR",
      error: errText.slice(0, 400) || `The LLM provider returned HTTP ${upstream.status}.`,
    });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

/** Routes `/api/architect/status` and `/api/architect/stream`; returns null for other paths. */
export async function routeArchitectRequest(
  request: Request,
  config: ArchitectProxyConfig,
): Promise<Response | null> {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "");
  if (pathname === "/api/architect/status") return handleArchitectStatus(request, config);
  if (pathname === "/api/architect/stream") return handleArchitectStream(request, config);
  return null;
}
