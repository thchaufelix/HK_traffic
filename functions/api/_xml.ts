export type PagesEventContext<Env = Record<string, unknown>> = {
  request: Request;
  functionPath: string;
  waitUntil: (promise: Promise<unknown>) => void;
  passThroughOnException: () => void;
  next: (input?: Request | string, init?: RequestInit) => Promise<Response>;
  env: Env;
  params: Record<string, string>;
  data: Record<string, unknown>;
};

export type PagesFunction<Env = Record<string, unknown>> = (
  context: PagesEventContext<Env>,
) => Response | Promise<Response>;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeXmlEntities(text: string): string {
  const withoutCdata = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const withNumeric = withoutCdata.replace(
    /&#x([0-9a-fA-F]+);|&#([0-9]+);/g,
    (match, hex: string | undefined, dec: string | undefined) => {
      const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(dec ?? "", 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
        return match;
      }
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    },
  );
  return withNumeric.replace(/&(amp|lt|gt|quot|apos);/g, (_match, name: string) => {
    return NAMED_ENTITIES[name] ?? _match;
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractTags(xml: string, tagName: string): string[] {
  const escaped = escapeRegExp(tagName);
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "gi");
  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    blocks.push(match[0]);
  }
  return blocks;
}

export function extractTagText(xmlBlock: string, tagName: string): string {
  const escaped = escapeRegExp(tagName);
  const paired = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "i");
  const match = paired.exec(xmlBlock);
  if (match) {
    return decodeXmlEntities(match[1]).trim();
  }
  const selfClosing = new RegExp(`<${escaped}(?:\\s[^>]*)?/>`, "i");
  if (selfClosing.test(xmlBlock)) {
    return "";
  }
  return "";
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = new Headers({
    "X-Content-Type-Options": "nosniff",
  });
  if (status !== 204) {
    headers.set("Content-Type", "application/json; charset=utf-8");
  }
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }
  const body = status === 204 ? null : JSON.stringify(data);
  return new Response(body, { status, headers });
}

interface OriginCheckResult {
  allowed: boolean;
  allowOrigin: string | null;
}

function parseAllowedOrigins(env?: Record<string, unknown>): string[] {
  const raw = env?.ALLOWED_ORIGINS;
  if (typeof raw !== "string") {
    return [];
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Validates the request Origin header against the current origin and optional ALLOWED_ORIGINS env var.
 * Requests without an Origin header (e.g. same-origin navigation or curl) are allowed without CORS headers.
 */
export function checkOrigin(
  request: Request,
  env?: Record<string, unknown>,
): OriginCheckResult {
  const origin = request.headers.get("Origin");
  if (!origin) {
    return { allowed: true, allowOrigin: null };
  }

  const requestOrigin = new URL(request.url).origin;
  if (origin === requestOrigin) {
    return { allowed: true, allowOrigin: origin };
  }

  const allowedExtras = parseAllowedOrigins(env);
  if (allowedExtras.includes(origin)) {
    return { allowed: true, allowOrigin: origin };
  }

  return { allowed: false, allowOrigin: null };
}

/**
 * Handles CORS preflight OPTIONS requests with strict origin validation.
 */
export function handleCorsOptions(context: PagesEventContext): Response {
  const { allowed, allowOrigin } = checkOrigin(context.request, context.env);
  if (!allowed) {
    return jsonResponse({ error: "Forbidden origin" }, 403, {
      Vary: "Origin",
      "Cache-Control": "no-store",
    });
  }

  const headers = new Headers({
    Vary: "Origin",
    Allow: "GET, OPTIONS",
  });
  if (allowOrigin) {
    headers.set("Access-Control-Allow-Origin", allowOrigin);
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  return new Response(null, { status: 204, headers });
}

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

interface MemoryCacheEntry {
  body: string;
  cacheControl: string;
  expiresAt: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();

function getDefaultCache(): EdgeCache | null {
  return typeof caches !== "undefined"
    ? ((caches as unknown as { default?: EdgeCache }).default ?? null)
    : null;
}

/**
 * Enforces strict origin validation and wraps a GET handler with Cloudflare edge caching
 * plus an in-isolate memory fallback cache (for *.workers.dev and warm isolates).
 */
export async function withEdgeCache(
  context: PagesEventContext,
  options: { browserTtlSeconds: number; edgeTtlSeconds: number },
  producer: () => Promise<Response>,
): Promise<Response> {
  const { allowed, allowOrigin } = checkOrigin(context.request, context.env);
  if (!allowed) {
    return jsonResponse({ error: "Forbidden origin" }, 403, {
      Vary: "Origin",
      "Cache-Control": "no-store",
    });
  }

  const decorateResponse = (
    res: Response,
    cacheStatus: "HIT" | "MEM-HIT" | "MISS",
  ): Response => {
    const headers = new Headers(res.headers);
    headers.set("X-Cache", cacheStatus);
    headers.set("Vary", "Origin");
    if (allowOrigin) {
      headers.set("Access-Control-Allow-Origin", allowOrigin);
    }
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  };

  const url = new URL(context.request.url);
  const cacheKeyUrl = `${url.origin}${url.pathname}`;
  const cacheKey = new Request(cacheKeyUrl, { method: "GET" });

  const cfCache = getDefaultCache();
  if (cfCache) {
    const cached = await cfCache.match(cacheKey);
    if (cached) {
      return decorateResponse(cached, "HIT");
    }
  }

  const mem = memoryCache.get(cacheKeyUrl);
  if (mem && mem.expiresAt > Date.now()) {
    const memRes = new Response(mem.body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": mem.cacheControl,
      },
    });
    return decorateResponse(memRes, "MEM-HIT");
  }

  const response = await producer();
  if (response.status === 200) {
    const bodyText = await response.text();
    const cacheControl = `public, max-age=${options.browserTtlSeconds}, s-maxage=${options.edgeTtlSeconds}`;
    // Keep Vary and Access-Control-Allow-Origin off the stored cache entry so Cloudflare Cache API caches reliably.
    const cacheableHeaders = {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": cacheControl,
    };

    memoryCache.set(cacheKeyUrl, {
      body: bodyText,
      cacheControl,
      expiresAt: Date.now() + options.edgeTtlSeconds * 1000,
    });

    if (cfCache) {
      context.waitUntil(
        cfCache.put(
          cacheKey,
          new Response(bodyText, { status: 200, headers: cacheableHeaders }),
        ),
      );
    }

    return decorateResponse(
      new Response(bodyText, { status: 200, headers: cacheableHeaders }),
      "MISS",
    );
  }

  const errorHeaders = new Headers(response.headers);
  errorHeaders.set("Cache-Control", "no-store");
  return decorateResponse(
    new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: errorHeaders,
    }),
    "MISS",
  );
}
