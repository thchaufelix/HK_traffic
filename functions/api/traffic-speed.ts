import {
  extractTags,
  extractTagText,
  jsonResponse,
  type PagesFunction,
} from "./_xml";

const UPSTREAM = "https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml";
const CACHE_CONTROL = "public, max-age=60, s-maxage=90";

export const onRequestOptions: PagesFunction = async () => {
  return jsonResponse(null, 204);
};

export const onRequestGet: PagesFunction = async () => {
  try {
    const upstream = await fetch(UPSTREAM, {
      headers: {
        Accept: "application/xml, text/xml",
        "User-Agent": "Mozilla/5.0 (compatible; HKLiveTrafficMap/1.0)",
        "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
      },
    });
    if (!upstream.ok) {
      return jsonResponse(
        { error: `Upstream traffic speed XML failed (${upstream.status})` },
        502,
      );
    }

    const xml = await upstream.text();
    const date = extractTagText(xml, "date");
    const time = extractTagText(xml, "time");
    const updatedAt =
      date && time ? `${date}T${time}+08:00` : new Date().toISOString();

    const segments: Record<string, { speed: number; valid: boolean }> = {};
    for (const block of extractTags(xml, "segment")) {
      const segmentId = extractTagText(block, "segment_id");
      if (!segmentId) {
        continue;
      }
      const parsed = Number.parseFloat(extractTagText(block, "speed"));
      segments[segmentId] = {
        speed: Number.isFinite(parsed) ? parsed : 0,
        valid: extractTagText(block, "valid").toUpperCase() === "Y",
      };
    }

    return jsonResponse(
      { updatedAt, segments },
      200,
      { "Cache-Control": CACHE_CONTROL },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upstream traffic speed fetch failed";
    return jsonResponse({ error: message }, 502);
  }
};
