import type { CctvCamera } from '../types/traffic';

export type CctvDirection = 'E' | 'W' | 'N' | 'S';

export interface CctvCameraWithDir extends CctvCamera {
  direction: CctvDirection | null;
}

export interface CctvStation {
  id: string;
  region: string;
  titleTc: string;
  titleEn: string;
  lat: number;
  lon: number;
  isBidirectional: boolean;
  axis: 'EW' | 'NS' | null;
  cameras: CctvCameraWithDir[];
}

export const DIRECTION_LABELS: Record<CctvDirection, { tc: string; en: string }> = {
  E: { tc: '東行', en: 'Eastbound' },
  W: { tc: '西行', en: 'Westbound' },
  N: { tc: '北行', en: 'Northbound' },
  S: { tc: '南行', en: 'Southbound' },
};

function extractDirection(cam: CctvCamera): CctvDirection | null {
  const combined = `${cam.descriptionTc ?? ''} ${cam.descriptionEn ?? ''}`;
  if (combined.includes('東行') || /Eastbound/i.test(combined)) return 'E';
  if (combined.includes('西行') || /Westbound/i.test(combined)) return 'W';
  if (combined.includes('南行') || /Southbound/i.test(combined)) return 'S';
  if (combined.includes('北行') || /Northbound/i.test(combined)) return 'N';
  return null;
}

function cleanBaseNameTc(text: string): string {
  return text
    .replace(/\[.*?\]/g, '')
    .replace(/[（(]\d+[)）]\s*$/g, '')
    .replace(/\s*[-–—]\s*(東行|西行|南行|北行|往.*)$/g, '')
    .replace(/(東行|西行|南行|北行)$/g, '')
    .replace(/[（(]\d+[)）]\s*$/g, '')
    .trim();
}

function extractRoadNameTc(baseNameTc: string): string {
  if (baseNameTc.includes('近')) {
    return baseNameTc.split('近', 1)[0].trim();
  }
  if (baseNameTc.includes('與')) {
    return baseNameTc.split('與', 1)[0].trim();
  }
  return baseNameTc;
}

function cleanBaseNameEn(text: string): string {
  return text
    .replace(/\[.*?\]/g, '')
    .replace(/[（(]\d+[)）]\s*$/g, '')
    .replace(/\s*[-–—]\s*(Eastbound|Westbound|Northbound|Southbound|towards.*)$/i, '')
    .replace(/\s+(Eastbound|Westbound|Northbound|Southbound)$/i, '')
    .replace(/[（(]\d+[)）]\s*$/g, '')
    .trim();
}

function extractRoadNameEn(baseNameEn: string): string {
  const match = baseNameEn.split(/\s+near\s+/i, 1);
  return (match[0] ?? baseNameEn).trim();
}

function distanceMeters(a: CctvCamera, b: CctvCamera): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const p1 = toRad(a.lat);
  const p2 = toRad(b.lat);
  const dp = toRad(b.lat - a.lat);
  const dl = toRad(b.lon - a.lon);
  const h =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

function isOpposite(a: CctvDirection | null, b: CctvDirection | null): boolean {
  if (!a || !b) return false;
  return (
    (a === 'E' && b === 'W') ||
    (a === 'W' && b === 'E') ||
    (a === 'N' && b === 'S') ||
    (a === 'S' && b === 'N')
  );
}

interface CandidatePair {
  tier: number;
  dist: number;
  i: number;
  j: number;
}

export function groupBidirectionalCameras(cameras: CctvCamera[]): CctvStation[] {
  const enriched: CctvCameraWithDir[] = cameras.map((cam) => ({
    ...cam,
    direction: extractDirection(cam),
  }));
  const baseTc = enriched.map((c) => cleanBaseNameTc(c.descriptionTc ?? ''));
  const roadTc = baseTc.map((bn) => extractRoadNameTc(bn));

  const candidates: CandidatePair[] = [];
  for (let i = 0; i < enriched.length; i += 1) {
    const ci = enriched[i];
    if (!ci.direction) continue;
    const bi = baseTc[i];
    const ri = roadTc[i];

    for (let j = i + 1; j < enriched.length; j += 1) {
      const cj = enriched[j];
      if (!isOpposite(ci.direction, cj.direction)) continue;

      const d = distanceMeters(ci, cj);
      const bj = baseTc[j];
      const rj = roadTc[j];

      if (bi && bi === bj && d <= 120) {
        candidates.push({ tier: 0, dist: d, i, j });
      } else if (
        ri.length >= 2 &&
        rj.length >= 2 &&
        (ri === rj || ri.startsWith(rj) || rj.startsWith(ri)) &&
        d <= 80
      ) {
        candidates.push({ tier: 1, dist: d, i, j });
      }
    }
  }

  candidates.sort((a, b) => a.tier - b.tier || a.dist - b.dist);

  const used = new Set<number>();
  const stations: CctvStation[] = [];

  for (const { i, j } of candidates) {
    if (used.has(i) || used.has(j)) continue;
    used.add(i);
    used.add(j);

    const a = enriched[i];
    const b = enriched[j];
    const firstIsA = a.direction === 'N' || a.direction === 'E';
    const first = firstIsA ? a : b;
    const second = firstIsA ? b : a;

    const bnFirstTc = cleanBaseNameTc(first.descriptionTc ?? '');
    const bnSecondTc = cleanBaseNameTc(second.descriptionTc ?? '');
    const titleTc =
      bnFirstTc && bnFirstTc === bnSecondTc
        ? bnFirstTc
        : extractRoadNameTc(bnFirstTc) || first.descriptionTc;

    const bnFirstEn = cleanBaseNameEn(first.descriptionEn ?? '');
    const bnSecondEn = cleanBaseNameEn(second.descriptionEn ?? '');
    const titleEn =
      bnFirstEn && bnFirstEn === bnSecondEn
        ? bnFirstEn
        : extractRoadNameEn(bnFirstEn) || bnFirstEn || first.descriptionEn;

    const axis: 'EW' | 'NS' =
      first.direction === 'N' || first.direction === 'S' ? 'NS' : 'EW';

    stations.push({
      id: `${first.key}+${second.key}`,
      region: first.region || second.region,
      titleTc,
      titleEn,
      lat: (first.lat + second.lat) / 2,
      lon: (first.lon + second.lon) / 2,
      isBidirectional: true,
      axis,
      cameras: [first, second],
    });
  }

  for (let i = 0; i < enriched.length; i += 1) {
    if (used.has(i)) continue;
    const cam = enriched[i];
    stations.push({
      id: cam.key,
      region: cam.region,
      titleTc: cam.descriptionTc || cam.descriptionEn || cam.key,
      titleEn: cam.descriptionEn || '',
      lat: cam.lat,
      lon: cam.lon,
      isBidirectional: false,
      axis: null,
      cameras: [cam],
    });
  }

  return stations;
}
