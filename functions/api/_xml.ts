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
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }
  const body = status === 204 ? null : JSON.stringify(data);
  return new Response(body, { status, headers });
}
