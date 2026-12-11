import { jsonResponse, type PagesEventContext } from "../functions/api/_xml";
import {
  onRequestGet as getTrafficNews,
  onRequestOptions as optionsTrafficNews,
} from "../functions/api/traffic-news";
import {
  onRequestGet as getTrafficSpeed,
  onRequestOptions as optionsTrafficSpeed,
} from "../functions/api/traffic-speed";

export type Env = Record<string, unknown> & {
  ALLOWED_ORIGINS?: string;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
};

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

function createPagesContext(
  request: Request,
  env: Env,
  ctx: WorkerExecutionContext,
  functionPath: string,
): PagesEventContext {
  return {
    request,
    functionPath,
    waitUntil: (promise) => ctx.waitUntil(promise),
    passThroughOnException: () => ctx.passThroughOnException(),
    next: () => env.ASSETS.fetch(request),
    env,
    params: {},
    data: {},
  };
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: WorkerExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (url.pathname === "/api/traffic-speed") {
      const context = createPagesContext(request, env, ctx, url.pathname);
      if (method === "GET") return getTrafficSpeed(context);
      if (method === "OPTIONS") return optionsTrafficSpeed(context);
      return jsonResponse({ error: `Method ${method} not allowed` }, 405, {
        Allow: "GET, OPTIONS",
      });
    }

    if (url.pathname === "/api/traffic-news") {
      const context = createPagesContext(request, env, ctx, url.pathname);
      if (method === "GET") return getTrafficNews(context);
      if (method === "OPTIONS") return optionsTrafficNews(context);
      return jsonResponse({ error: `Method ${method} not allowed` }, 405, {
        Allow: "GET, OPTIONS",
      });
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "Not Found" }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
