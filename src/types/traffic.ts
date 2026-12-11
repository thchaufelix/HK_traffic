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
