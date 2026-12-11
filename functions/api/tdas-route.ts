import { jsonResponse, type PagesFunction } from "./_xml";

const TDAS_URL = "https://tdas-api.hkemobility.gov.hk/tdas/api/route";
const CENTRELINE_MISS = "No road centreline is found";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function normalizePoint(point: unknown, label: string): JsonObject {
  if (!isObject(point)) {
    throw new Error(`${label} is required`);
  }

  const next: JsonObject = { ...point };
  if (next.long == null && (next.lng != null || next.lon != null)) {
    next.long = next.lng ?? next.lon;
    delete next.lng;
    delete next.lon;
  }

  const buffer = toNumber(next.buffer);
  if (next.buffer == null || buffer === null || buffer <= 0) {
    next.buffer = 100;
  }

  const hasWgs = next.lat != null && next.long != null;
  const hasHk80 = next.x != null && next.y != null;
  if (!hasWgs && !hasHk80) {
    throw new Error(`${label} is invalid`);
  }
  return next;
}

async function postTdas(payload: unknown): Promise<{ status: number; text: string }> {
  const upstream = await fetch(TDAS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return { status: upstream.status, text: await upstream.text() };
}

function parseUpstreamJson(text: string, status: number): Response {
  try {
    return jsonResponse(JSON.parse(text) as unknown, status);
  } catch {
    return jsonResponse(
      { error: text || "Invalid upstream JSON" },
      status >= 400 ? status : 502,
    );
  }
}

export const onRequestOptions: PagesFunction = async () => {
  return jsonResponse(null, 204);
};

export const onRequestPost: PagesFunction = async (context) => {
  let body: JsonObject;
  try {
    body = (await context.request.json()) as JsonObject;
    if (!isObject(body)) {
      throw new Error("Invalid JSON body");
    }
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  let start: JsonObject;
  let end: JsonObject;
  try {
    start = normalizePoint(body.start, "start");
    end = normalizePoint(body.end, "end");
  } catch (error) {
    const message = error instanceof Error ? error.message : "start and end are required";
    return jsonResponse({ error: message }, 400);
  }

  const payload: JsonObject = { start, end };
  if (body.departIn !== undefined) payload.departIn = body.departIn;
  if (body.lang !== undefined) payload.lang = body.lang;
  if (body.type !== undefined) payload.type = body.type;
  if (body.tunnel !== undefined) payload.tunnel = body.tunnel;

  try {
    let { status, text } = await postTdas(payload);
    if (status === 400 && text.includes(CENTRELINE_MISS)) {
      const retryPayload: JsonObject = {
        ...payload,
        start: { ...start, buffer: 300 },
        end: { ...end, buffer: 300 },
      };
      ({ status, text } = await postTdas(retryPayload));
    }
    return parseUpstreamJson(text, status);
  } catch (error) {
    const message = error instanceof Error ? error.message : "TDAS upstream request failed";
    return jsonResponse({ error: message }, 502);
  }
};
