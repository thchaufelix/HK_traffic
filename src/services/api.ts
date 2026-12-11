import type {
  CctvCamera,
  RoadFeatureCollection,
  TrafficNewsResponse,
  TrafficSpeedResponse,
} from '../types/traffic';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `HTTP ${res.status} (${res.statusText})`;
    try {
      const text = await res.text();
      if (text) {
        try {
          const parsed = JSON.parse(text) as { Message?: string; error?: string; message?: string };
          message = parsed.Message || parsed.error || parsed.message || text;
        } catch {
          message = text;
        }
      }
    } catch {
      // Ignore body parse errors and keep HTTP status message.
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function fetchRoadNetwork(signal?: AbortSignal): Promise<RoadFeatureCollection> {
  return fetchJson<RoadFeatureCollection>('/data/hk-traffic-roads.geojson', { signal });
}

export function fetchCctvCameras(signal?: AbortSignal): Promise<CctvCamera[]> {
  return fetchJson<CctvCamera[]>('/data/cctv-cameras.json', { signal });
}

export function fetchTrafficSpeed(signal?: AbortSignal): Promise<TrafficSpeedResponse> {
  return fetchJson<TrafficSpeedResponse>('/api/traffic-speed', {
    cache: 'no-store',
    signal,
  });
}

export function fetchTrafficNews(signal?: AbortSignal): Promise<TrafficNewsResponse> {
  return fetchJson<TrafficNewsResponse>('/api/traffic-news', {
    cache: 'no-store',
    signal,
  });
}

export function buildCctvSnapshotUrl(key: string, timestamp = Date.now()): string {
  return `https://tdcctv.data.one.gov.hk/${encodeURIComponent(key)}.JPG?t=${timestamp}`;
}
