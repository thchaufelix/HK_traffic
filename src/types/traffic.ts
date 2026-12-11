export type BasemapTheme = 'dark' | 'light' | 'landsd';

export type RegionCode = 'HKI' | 'KLN' | 'NT' | 'ALL';

export interface RoadProperties {
  ROUTE_ID: string;
  ROAD_NAME_TC: string;
  ROAD_NAME_EN: string;
}

export interface RoadFeature {
  type: 'Feature';
  id?: number | string;
  properties: RoadProperties;
  geometry: {
    type: 'LineString' | 'MultiLineString';
    coordinates: number[][] | number[][][];
  };
}

export interface RoadFeatureCollection {
  type: 'FeatureCollection';
  features: RoadFeature[];
}

export interface TrafficSegmentSpeed {
  speed: number;
  valid: boolean;
}

export interface TrafficSpeedResponse {
  updatedAt: string;
  segments: Record<string, TrafficSegmentSpeed>;
}

export interface CctvCamera {
  key: string;
  region: 'HKI' | 'KLN' | 'NT' | string;
  descriptionTc: string;
  descriptionEn: string;
  lat: number;
  lon: number;
}

export interface TrafficNewsItem {
  id: string;
  title: string;
  description: string;
  region: RegionCode;
  date: string;
  status: string;
}

export interface TrafficNewsResponse {
  updatedAt: string;
  items: TrafficNewsItem[];
}

export type DepartInMinutes = 0 | 15 | 30 | 45 | 60 | 75 | 90;
export type TunnelCode = 'cht' | 'eht' | 'wht';

export interface Wgs84Point {
  lat: number;
  long: number;
  buffer?: number;
}

export interface TdasRouteRequest {
  start: Wgs84Point;
  end: Wgs84Point;
  departIn?: DepartInMinutes;
  lang?: 'tc' | 'sc' | 'en';
  type?: 'ST' | 'SD';
  tunnel?: TunnelCode;
}

export interface TdasAltRoute {
  name: TunnelCode;
  distU: string;
  eta: string;
}

export interface TdasRouteSegment {
  dir: 0 | 1 | 2 | 3 | 4;
  rid: number[];
  ped?: Array<{ id: number; desc: string }>;
}

export interface TdasRoutePart {
  start: { rid: number; intersect: [number, number] };
  end: { rid: number; intersect: [number, number] };
  segment: TdasRouteSegment[];
}

export interface TdasRouteResponse {
  jSpeed: string;
  distM: number;
  distU: string;
  eta: string;
  cht: boolean;
  wht: boolean;
  eht: boolean;
  ar?: TdasAltRoute[];
  route: TdasRoutePart[];
}

export type PickTarget = 'origin' | 'destination' | null;
