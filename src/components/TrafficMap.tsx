import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Camera, ImageOff, RefreshCw } from 'lucide-react';
import { buildCctvSnapshotUrl } from '../services/api';
import type {
  BasemapTheme,
  CctvCamera,
  PickTarget,
  RoadFeatureCollection,
  TdasRouteResponse,
  TrafficSpeedResponse,
  Wgs84Point,
} from '../types/traffic';

const HK_CENTER: [number, number] = [114.1694, 22.3193];
const HK_DEFAULT_ZOOM = 11;

interface TrafficMapProps {
  basemap: BasemapTheme;
  showSpeedLayer: boolean;
  showCctvLayer: boolean;
  roadsData: RoadFeatureCollection | null;
  speedData: TrafficSpeedResponse | null;
  cameras: CctvCamera[];
  origin: Wgs84Point | null;
  destination: Wgs84Point | null;
  pickTarget: PickTarget;
  tdasRoute: TdasRouteResponse | null;
  onPickCoordinate: (target: 'origin' | 'destination', point: Wgs84Point) => void;
  onBasemapFallback?: () => void;
}

interface HoveredRoad {
  routeId: string;
  nameTc: string;
  nameEn: string;
  speed: number | null;
  valid: boolean;
  x: number;
  y: number;
}

interface SelectedCamera {
  key: string;
  region: string;
  descriptionTc: string;
  descriptionEn: string;
  lat: number;
  lon: number;
}

function createBaseStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf',
    sources: {
      'carto-dark': {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
          'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
          'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
          'https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors © CARTO',
      },
      'carto-light': {
        type: 'raster',
        tiles: [
          'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
          'https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
          'https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
          'https://d.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        attribution: '© OpenStreetMap contributors © CARTO',
      },
      'landsd-base': {
        type: 'raster',
        tiles: [
          'https://mapapi.hkmapservice.gov.hk/osm/basemap/WGS84/tile/{z}/{y}/{x}.png',
        ],
        tileSize: 256,
        bounds: [113.8, 22.12, 114.5, 22.62],
        attribution: '© 香港地政總署 Lands Department',
      },
      'landsd-label': {
        type: 'raster',
        tiles: [
          'https://mapapi.hkmapservice.gov.hk/osm/label/tc/WGS84/tile/{z}/{y}/{x}.png',
        ],
        tileSize: 256,
        bounds: [113.8, 22.12, 114.5, 22.62],
      },
    },
    layers: [
      {
        id: 'basemap-dark',
        type: 'raster',
        source: 'carto-dark',
        layout: { visibility: 'visible' },
      },
      {
        id: 'basemap-light',
        type: 'raster',
        source: 'carto-light',
        layout: { visibility: 'none' },
      },
      {
        id: 'basemap-landsd',
        type: 'raster',
        source: 'landsd-base',
        layout: { visibility: 'none' },
      },
      {
        id: 'basemap-landsd-label',
        type: 'raster',
        source: 'landsd-label',
        layout: { visibility: 'none' },
      },
    ],
  };
}

function getSpeedStatusInfo(speed: number | null, valid: boolean): {
  label: string;
  badgeClass: string;
} {
  if (!valid || speed === null) {
    return {
      label: '無實時數據 No Data',
      badgeClass: 'bg-slate-600/80 text-slate-200',
    };
  }
  if (speed >= 40) {
    return {
      label: '暢順 Smooth',
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
    };
  }
  if (speed >= 20) {
    return {
      label: '緩慢 Moderate',
      badgeClass: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
    };
  }
  return {
    label: '擠塞 Congested',
    badgeClass: 'bg-rose-500/20 text-rose-300 border border-rose-500/40',
  };
}

function CctvPopupCard({ camera }: { camera: SelectedCamera }) {
  const [timestamp, setTimestamp] = useState<number>(() => Date.now());
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setTimestamp(Date.now());
    setHasError(false);
    setIsLoading(true);
  }, [camera.key]);

  const imgUrl = buildCctvSnapshotUrl(camera.key, timestamp);

  const handleRefresh = () => {
    setHasError(false);
    setIsLoading(true);
    setTimestamp(Date.now());
  };

  return (
    <div className="w-72 bg-slate-900 text-slate-100 border border-slate-700/80 rounded-xl overflow-hidden">
      <div className="px-3 py-2.5 bg-slate-950/90 border-b border-slate-800 pr-8">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-400">
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span>{camera.region}</span>
          <span className="text-slate-500">•</span>
          <span className="font-mono text-slate-400">{camera.key}</span>
        </div>
        <p className="text-xs font-semibold text-white mt-0.5 leading-snug">
          {camera.descriptionTc || camera.descriptionEn}
        </p>
        {camera.descriptionTc && camera.descriptionEn && (
          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
            {camera.descriptionEn}
          </p>
        )}
      </div>

      <div className="relative bg-slate-950 aspect-[4/3] w-full flex items-center justify-center">
        {hasError ? (
          <div className="flex flex-col items-center justify-center p-4 text-center text-slate-400">
            <ImageOff className="w-7 h-7 mb-2 text-slate-500" />
            <p className="text-xs font-medium text-slate-300">未能載入實時影像</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Snapshot unavailable</p>
          </div>
        ) : (
          <>
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-xs text-slate-300">
                載入影像中 Loading...
              </div>
            )}
            <img
              src={imgUrl}
              alt={camera.descriptionEn || camera.descriptionTc || camera.key}
              className="w-full h-full object-cover"
              onLoad={() => setIsLoading(false)}
              onError={() => {
                setIsLoading(false);
                setHasError(true);
              }}
            />
          </>
        )}
      </div>

      <div className="px-3 py-2 bg-slate-900/95 border-t border-slate-800 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">
          {new Date(timestamp).toLocaleTimeString('zh-HK', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
        <button
          type="button"
          onClick={handleRefresh}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 border border-sky-500/30 transition-colors"
        >
          <RefreshCw className="w-3 h-3" />
          刷新影像 Refresh
        </button>
      </div>
    </div>
  );
}

function createMarkerElement(label: string, colorClass: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'flex flex-col items-center cursor-grab active:cursor-grabbing select-none';
  el.innerHTML = `
    <div class="w-7 h-7 rounded-full ${colorClass} text-white font-bold text-xs flex items-center justify-center shadow-lg border-2 border-white">
      ${label}
    </div>
    <div class="w-0.5 h-2 bg-white/90 shadow"></div>
  `;
  return el;
}

export const TrafficMap: React.FC<TrafficMapProps> = ({
  basemap,
  showSpeedLayer,
  showCctvLayer,
  roadsData,
  speedData,
  cameras,
  origin,
  destination,
  pickTarget,
  tdasRoute,
  onPickCoordinate,
  onBasemapFallback,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const originMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);

  const popupRef = useRef<maplibregl.Popup | null>(null);
  const popupNodeRef = useRef<HTMLDivElement | null>(null);
  const [selectedCamera, setSelectedCamera] = useState<SelectedCamera | null>(null);
  const [hoveredRoad, setHoveredRoad] = useState<HoveredRoad | null>(null);

  const pickTargetRef = useRef<PickTarget>(pickTarget);
  pickTargetRef.current = pickTarget;

  const onPickRef = useRef(onPickCoordinate);
  onPickRef.current = onPickCoordinate;

  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;

  const speedDataRef = useRef(speedData);
  speedDataRef.current = speedData;

  const onFallbackRef = useRef(onBasemapFallback);
  onFallbackRef.current = onBasemapFallback;

  const landsdErrorsRef = useRef(0);

  // Build route highlight GeoJSON from TDAS route RIDs joined with road network.
  const routeHighlightGeoJson = useMemo<RoadFeatureCollection>(() => {
    if (!tdasRoute || !roadsData) {
      return { type: 'FeatureCollection', features: [] };
    }
    const rids = new Set<string>();
    for (const part of tdasRoute.route ?? []) {
      if (part.start?.rid != null) rids.add(String(part.start.rid));
      if (part.end?.rid != null) rids.add(String(part.end.rid));
      for (const seg of part.segment ?? []) {
        for (const id of seg.rid ?? []) {
          rids.add(String(id));
        }
      }
    }
    if (rids.size === 0) {
      return { type: 'FeatureCollection', features: [] };
    }
    return {
      type: 'FeatureCollection',
      features: roadsData.features.filter((f) => rids.has(String(f.properties.ROUTE_ID))),
    };
  }, [tdasRoute, roadsData]);

  const cctvGeoJson = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: cameras.map((cam) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [cam.lon, cam.lat],
        },
        properties: {
          key: cam.key,
          region: cam.region,
          descriptionTc: cam.descriptionTc,
          descriptionEn: cam.descriptionEn,
          lat: cam.lat,
          lon: cam.lon,
        },
      })),
    };
  }, [cameras]);

  // Initialize MapLibre GL once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: createBaseStyle(),
      center: HK_CENTER,
      zoom: HK_DEFAULT_ZOOM,
      minZoom: 9.5,
      maxZoom: 18,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 100, unit: 'metric' }),
      'bottom-left'
    );

    const popupContainer = document.createElement('div');
    popupNodeRef.current = popupContainer;

    map.on('load', () => {
      // Traffic roads source & layers
      map.addSource('roads', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        promoteId: 'ROUTE_ID',
      });

      map.addLayer({
        id: 'roads-casing',
        type: 'line',
        source: 'roads',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: 'visible',
        },
        paint: {
          'line-color': 'rgba(15, 23, 42, 0.55)',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 6, 17, 10],
        },
      });

      map.addLayer({
        id: 'roads-speed',
        type: 'line',
        source: 'roads',
        layout: {
          'line-join': 'round',
          'line-cap': 'round',
          visibility: 'visible',
        },
        paint: {
          'line-color': [
            'case',
            ['!=', ['feature-state', 'valid'], true],
            '#94a3b8',
            ['>=', ['feature-state', 'speed'], 40],
            '#22c55e',
            ['>=', ['feature-state', 'speed'], 20],
            '#eab308',
            ['>=', ['feature-state', 'speed'], 0],
            '#ef4444',
            '#94a3b8',
          ],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.8, 14, 4, 17, 7],
          'line-opacity': 0.92,
        },
      });

      // Highlighted TDAS Route layer
      map.addSource('tdas-route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'tdas-route-glow',
        type: 'line',
        source: 'tdas-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#38bdf8',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 6, 14, 10, 17, 14],
          'line-opacity': 0.35,
        },
      });

      map.addLayer({
        id: 'tdas-route-line',
        type: 'line',
        source: 'tdas-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#38bdf8',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 14, 5, 17, 7.5],
          'line-opacity': 0.95,
        },
      });

      // CCTV clustered GeoJSON source & layers
      map.addSource('cctv', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 48,
      });

      map.addLayer({
        id: 'cctv-clusters',
        type: 'circle',
        source: 'cctv',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step',
            ['get', 'point_count'],
            '#0284c7',
            15,
            '#2563eb',
            40,
            '#4f46e5',
          ],
          'circle-radius': ['step', ['get', 'point_count'], 15, 15, 19, 40, 23],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#e0f2fe',
          'circle-opacity': 0.92,
        },
      });

      map.addLayer({
        id: 'cctv-cluster-count',
        type: 'symbol',
        source: 'cctv',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Open Sans Bold', 'Open Sans Regular'],
          'text-size': 12,
        },
        paint: {
          'text-color': '#ffffff',
        },
      });

      map.addLayer({
        id: 'cctv-unclustered',
        type: 'circle',
        source: 'cctv',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': '#0ea5e9',
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5.5, 15, 8],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });

      // Hover tooltip for road segments
      map.on('mousemove', 'roads-speed', (e) => {
        if (pickTargetRef.current) {
          setHoveredRoad(null);
          return;
        }
        const feature = e.features?.[0];
        if (!feature) return;
        map.getCanvas().style.cursor = 'pointer';
        const props = feature.properties as Record<string, unknown>;
        const routeId = String(props?.ROUTE_ID ?? feature.id ?? '');
        const seg = speedDataRef.current?.segments?.[routeId];
        setHoveredRoad({
          routeId,
          nameTc: String(props?.ROAD_NAME_TC ?? ''),
          nameEn: String(props?.ROAD_NAME_EN ?? ''),
          speed: seg ? seg.speed : null,
          valid: Boolean(seg?.valid),
          x: e.point.x,
          y: e.point.y,
        });
      });

      map.on('mouseleave', 'roads-speed', () => {
        if (!pickTargetRef.current) {
          map.getCanvas().style.cursor = '';
        }
        setHoveredRoad(null);
      });

      // Tap / click road fallback for mobile touchscreens
      map.on('click', 'roads-speed', (e) => {
        if (pickTargetRef.current) return;
        const cctvHits = map.queryRenderedFeatures(e.point, {
          layers: ['cctv-clusters', 'cctv-unclustered'],
        });
        if (cctvHits.length > 0) return;

        const feature = e.features?.[0];
        if (!feature) return;
        const props = feature.properties as Record<string, unknown>;
        const routeId = String(props?.ROUTE_ID ?? feature.id ?? '');
        const seg = speedDataRef.current?.segments?.[routeId];
        setHoveredRoad({
          routeId,
          nameTc: String(props?.ROAD_NAME_TC ?? ''),
          nameEn: String(props?.ROAD_NAME_EN ?? ''),
          speed: seg ? seg.speed : null,
          valid: Boolean(seg?.valid),
          x: e.point.x,
          y: e.point.y,
        });
      });

      // CCTV cluster zoom
      map.on('click', 'cctv-clusters', async (e) => {
        if (pickTargetRef.current) return;
        const features = map.queryRenderedFeatures(e.point, { layers: ['cctv-clusters'] });
        const clusterFeature = features[0];
        if (!clusterFeature) return;
        const clusterId = clusterFeature.properties?.cluster_id as number | undefined;
        if (clusterId === undefined) return;
        const source = map.getSource('cctv') as maplibregl.GeoJSONSource | undefined;
        if (!source) return;
        try {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          const coords = (clusterFeature.geometry as GeoJSON.Point).coordinates as [
            number,
            number,
          ];
          map.easeTo({ center: coords, zoom });
        } catch {
          // Ignore cluster expansion error
        }
      });

      map.on('mouseenter', 'cctv-clusters', () => {
        if (!pickTargetRef.current) map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'cctv-clusters', () => {
        if (!pickTargetRef.current) map.getCanvas().style.cursor = '';
      });

      // Individual CCTV popup
      map.on('click', 'cctv-unclustered', (e) => {
        if (pickTargetRef.current) return;
        const feature = e.features?.[0];
        if (!feature || !popupNodeRef.current) return;
        const props = feature.properties as Record<string, unknown>;
        const coords = (feature.geometry as GeoJSON.Point).coordinates as [number, number];
        const cam: SelectedCamera = {
          key: String(props.key ?? ''),
          region: String(props.region ?? ''),
          descriptionTc: String(props.descriptionTc ?? ''),
          descriptionEn: String(props.descriptionEn ?? ''),
          lat: Number(props.lat ?? coords[1]),
          lon: Number(props.lon ?? coords[0]),
        };

        setSelectedCamera(cam);
        if (popupRef.current) {
          popupRef.current.remove();
        }
        const popup = new maplibregl.Popup({
          closeButton: true,
          closeOnClick: true,
          maxWidth: '300px',
          offset: 10,
        })
          .setLngLat(coords)
          .setDOMContent(popupNodeRef.current)
          .addTo(map);
        popup.on('close', () => {
          setSelectedCamera(null);
        });
        popupRef.current = popup;
      });

      map.on('mouseenter', 'cctv-unclustered', () => {
        if (!pickTargetRef.current) map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'cctv-unclustered', () => {
        if (!pickTargetRef.current) map.getCanvas().style.cursor = '';
      });

      // Map click handler for Origin / Destination picking
      map.on('click', (e) => {
        const target = pickTargetRef.current;
        if (!target) return;
        onPickRef.current(target, {
          lat: Number(e.lngLat.lat.toFixed(6)),
          long: Number(e.lngLat.lng.toFixed(6)),
          buffer: 100,
        });
      });

      setMapReady(true);
    });

    // Graceful fallback if LandsD tiles fail to load
    map.on('error', (e) => {
      const sourceId = (e as { sourceId?: string }).sourceId;
      if (
        basemapRef.current === 'landsd' &&
        (sourceId === 'landsd-base' || sourceId === 'landsd-label')
      ) {
        landsdErrorsRef.current += 1;
        if (landsdErrorsRef.current >= 4) {
          landsdErrorsRef.current = 0;
          onFallbackRef.current?.();
        }
      }
    });

    mapRef.current = map;

    return () => {
      popupRef.current?.remove();
      originMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Update cursor when pickTarget changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pickTarget ? 'crosshair' : '';
    if (pickTarget) {
      setHoveredRoad(null);
    }
  }, [pickTarget]);

  // Switch basemap visibility cleanly without resetting GeoJSON sources.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    landsdErrorsRef.current = 0;
    const setVis = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
      }
    };
    setVis('basemap-dark', basemap === 'dark');
    // Keep Carto Positron beneath LandsD so areas outside HK or slow tiles never show blank void.
    setVis('basemap-light', basemap === 'light' || basemap === 'landsd');
    setVis('basemap-landsd', basemap === 'landsd');
    setVis('basemap-landsd-label', basemap === 'landsd');
  }, [basemap, mapReady]);

  // Toggle speed & CCTV layer visibility.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const speedVis = showSpeedLayer ? 'visible' : 'none';
    if (map.getLayer('roads-casing')) map.setLayoutProperty('roads-casing', 'visibility', speedVis);
    if (map.getLayer('roads-speed')) map.setLayoutProperty('roads-speed', 'visibility', speedVis);

    const cctvVis = showCctvLayer ? 'visible' : 'none';
    if (map.getLayer('cctv-clusters')) map.setLayoutProperty('cctv-clusters', 'visibility', cctvVis);
    if (map.getLayer('cctv-cluster-count'))
      map.setLayoutProperty('cctv-cluster-count', 'visibility', cctvVis);
    if (map.getLayer('cctv-unclustered'))
      map.setLayoutProperty('cctv-unclustered', 'visibility', cctvVis);

    if (!showCctvLayer && popupRef.current) {
      popupRef.current.remove();
      setSelectedCamera(null);
    }
  }, [showSpeedLayer, showCctvLayer, mapReady]);

  // Push road GeoJSON into source.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !roadsData) return;
    const source = map.getSource('roads') as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(roadsData as unknown as GeoJSON.GeoJSON);
    }
  }, [roadsData, mapReady]);

  // Join live speed data via setFeatureState.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !roadsData) return;

    const segments = speedData?.segments ?? {};
    for (const feature of roadsData.features) {
      const routeId = String(feature.properties?.ROUTE_ID ?? feature.id ?? '');
      if (!routeId) continue;
      const seg = segments[routeId];
      map.setFeatureState(
        { source: 'roads', id: routeId },
        {
          speed: seg ? seg.speed : null,
          valid: seg ? seg.valid : false,
        }
      );
    }
  }, [roadsData, speedData, mapReady]);

  // Push CCTV GeoJSON into source.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource('cctv') as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(cctvGeoJson as unknown as GeoJSON.GeoJSON);
    }
  }, [cctvGeoJson, mapReady]);

  // Update TDAS route highlight source.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const source = map.getSource('tdas-route') as maplibregl.GeoJSONSource | undefined;
    if (source) {
      source.setData(routeHighlightGeoJson as unknown as GeoJSON.GeoJSON);
    }
  }, [routeHighlightGeoJson, mapReady]);

  // Manage Origin & Destination markers (draggable).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (origin) {
      if (!originMarkerRef.current) {
        const marker = new maplibregl.Marker({
          element: createMarkerElement('起', 'bg-emerald-500'),
          anchor: 'bottom',
          draggable: true,
        })
          .setLngLat([origin.long, origin.lat])
          .addTo(map);
        marker.on('dragend', () => {
          const lngLat = marker.getLngLat();
          onPickRef.current('origin', {
            lat: Number(lngLat.lat.toFixed(6)),
            long: Number(lngLat.lng.toFixed(6)),
            buffer: 100,
          });
        });
        originMarkerRef.current = marker;
      } else {
        originMarkerRef.current.setLngLat([origin.long, origin.lat]);
      }
    } else if (originMarkerRef.current) {
      originMarkerRef.current.remove();
      originMarkerRef.current = null;
    }

    if (destination) {
      if (!destMarkerRef.current) {
        const marker = new maplibregl.Marker({
          element: createMarkerElement('終', 'bg-rose-500'),
          anchor: 'bottom',
          draggable: true,
        })
          .setLngLat([destination.long, destination.lat])
          .addTo(map);
        marker.on('dragend', () => {
          const lngLat = marker.getLngLat();
          onPickRef.current('destination', {
            lat: Number(lngLat.lat.toFixed(6)),
            long: Number(lngLat.lng.toFixed(6)),
            buffer: 100,
          });
        });
        destMarkerRef.current = marker;
      } else {
        destMarkerRef.current.setLngLat([destination.long, destination.lat]);
      }
    } else if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }
  }, [origin, destination, mapReady]);

  const speedInfo = hoveredRoad
    ? getSpeedStatusInfo(hoveredRoad.speed, hoveredRoad.valid)
    : null;

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {hoveredRoad && speedInfo && (
        <div
          className="pointer-events-none absolute z-30 max-w-xs px-3 py-2 rounded-lg bg-slate-900/95 border border-slate-700/80 shadow-xl backdrop-blur-md text-slate-100"
          style={{
            left: Math.min(hoveredRoad.x + 14, window.innerWidth - 260),
            top: Math.max(hoveredRoad.y - 14, 12),
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white leading-snug">
                {hoveredRoad.nameTc || hoveredRoad.nameEn || `路段 #${hoveredRoad.routeId}`}
              </p>
              {hoveredRoad.nameTc && hoveredRoad.nameEn && (
                <p className="text-[11px] text-slate-400 leading-snug">{hoveredRoad.nameEn}</p>
              )}
            </div>
            <span className="text-[10px] font-mono text-slate-500 shrink-0">
              #{hoveredRoad.routeId}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-white">
              {hoveredRoad.valid && hoveredRoad.speed !== null
                ? `${hoveredRoad.speed} km/h`
                : '— km/h'}
            </span>
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${speedInfo.badgeClass}`}>
              {speedInfo.label}
            </span>
          </div>
        </div>
      )}

      {selectedCamera &&
        popupNodeRef.current &&
        createPortal(<CctvPopupCard camera={selectedCamera} />, popupNodeRef.current)}
    </div>
  );
};
