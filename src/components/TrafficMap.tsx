import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Supercluster from 'supercluster';
import { Camera, ImageOff, RefreshCw } from 'lucide-react';
import { buildCctvSnapshotUrl } from '../services/api';
import {
  DIRECTION_LABELS,
  groupBidirectionalCameras,
  type CctvCameraWithDir,
  type CctvStation,
} from '../utils/cctvGrouping';
import type {
  BasemapTheme,
  CctvCamera,
  RoadFeature,
  RoadFeatureCollection,
  TrafficSpeedResponse,
} from '../types/traffic';

const HK_CENTER: L.LatLngExpression = [22.3193, 114.1694];
const HK_DEFAULT_ZOOM = 11;

interface TrafficMapProps {
  basemap: BasemapTheme;
  showSpeedLayer: boolean;
  showCctvLayer: boolean;
  roadsData: RoadFeatureCollection | null;
  speedData: TrafficSpeedResponse | null;
  cameras: CctvCamera[];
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

interface StationPointProps {
  stationId: string;
  cameraCount: number;
}

interface StationClusterProps {
  cameraCount: number;
}

function getSpeedColor(speed: number | null | undefined, valid: boolean): string {
  if (!valid || speed === null || speed === undefined || !Number.isFinite(speed)) {
    return '#94a3b8';
  }
  if (speed >= 40) return '#22c55e';
  if (speed >= 20) return '#eab308';
  return '#ef4444';
}

function getRoadWeight(zoom: number): number {
  if (zoom <= 11) return 2.5;
  if (zoom <= 13) return 3.5;
  if (zoom <= 15) return 5;
  return 6.5;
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createClusterIcon(count: number, label: string): L.DivIcon {
  const bg = count >= 40 ? '#4f46e5' : count >= 15 ? '#2563eb' : '#0284c7';
  const size = count >= 40 ? 44 : count >= 15 ? 38 : 32;
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;background:${bg};border:2px solid #e0f2fe;border-radius:9999px;display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:12px;box-shadow:0 4px 12px rgba(2,6,23,0.45);cursor:pointer;">${escapeHtml(label)}</div>`,
  });
}

function createCameraIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: '<div style="width:14px;height:14px;background:#0ea5e9;border:2px solid #ffffff;border-radius:9999px;box-shadow:0 2px 6px rgba(2,6,23,0.55);cursor:pointer;"></div>',
  });
}

function createBidirectionalIcon(axis: 'EW' | 'NS' | null): L.DivIcon {
  const arrow = axis === 'NS' ? '⇅' : '⇄';
  return L.divIcon({
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div title="來回線雙鏡頭 Bidirectional CCTV" style="width:22px;height:22px;background:#7c3aed;border:2px solid #f5f3ff;border-radius:9999px;display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:700;font-size:12px;line-height:1;box-shadow:0 3px 8px rgba(76,29,149,0.55);cursor:pointer;">${arrow}</div>`,
  });
}

function CameraSnapshotPane({
  camera,
  timestamp,
  compactHeader,
}: {
  camera: CctvCameraWithDir;
  timestamp: number;
  compactHeader: boolean;
}) {
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setHasError(false);
    setIsLoading(true);
  }, [camera.key, timestamp]);

  const imgUrl = buildCctvSnapshotUrl(camera.key, timestamp);
  const dirLabel = camera.direction ? DIRECTION_LABELS[camera.direction] : null;
  const cleanTc = (camera.descriptionTc || '').replace(/\s*\[.*?\]\s*$/, '');

  return (
    <div className="rounded-lg overflow-hidden border border-slate-800 bg-slate-950 flex flex-col">
      {compactHeader && (
        <div className="px-2.5 py-1.5 bg-slate-900/90 border-b border-slate-800/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {dirLabel && (
              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 text-[10px] font-semibold shrink-0">
                {dirLabel.tc} {dirLabel.en}
              </span>
            )}
            <span className="text-[10px] font-mono text-slate-400 truncate">{camera.key}</span>
          </div>
        </div>
      )}
      {compactHeader && cleanTc && (
        <div className="px-2.5 py-1 bg-slate-950/90 border-b border-slate-800/60 text-[11px] text-slate-300 truncate">
          {cleanTc}
        </div>
      )}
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
    </div>
  );
}

function CctvPopupCard({ station }: { station: CctvStation }) {
  const [timestamp, setTimestamp] = useState<number>(() => Date.now());

  useEffect(() => {
    setTimestamp(Date.now());
  }, [station.id]);

  const handleRefresh = () => {
    setTimestamp(Date.now());
  };

  const singleCam = station.cameras[0];
  const singleDir = singleCam?.direction ? DIRECTION_LABELS[singleCam.direction] : null;

  return (
    <div
      className={`${
        station.isBidirectional
          ? 'w-[540px] max-w-[calc(100vw-2rem)]'
          : 'w-72'
      } bg-slate-900 text-slate-100 border border-slate-700/80 rounded-xl overflow-hidden`}
    >
      <div className="px-3 py-2.5 bg-slate-950/90 border-b border-slate-800 pr-8">
        <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-medium text-sky-400">
          <Camera className="w-3.5 h-3.5 shrink-0" />
          <span>{station.region}</span>
          <span className="text-slate-500">•</span>
          {station.isBidirectional ? (
            <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 text-[10px] font-semibold">
              來回線雙鏡頭 Bidirectional
            </span>
          ) : (
            <>
              <span className="font-mono text-slate-400">{singleCam?.key}</span>
              {singleDir && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-500/40 text-[10px]">
                  {singleDir.tc}
                </span>
              )}
            </>
          )}
        </div>
        <p className="text-xs font-semibold text-white mt-0.5 leading-snug">
          {station.titleTc || station.titleEn}
        </p>
        {station.titleTc && station.titleEn && (
          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{station.titleEn}</p>
        )}
      </div>

      {station.isBidirectional ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 bg-slate-950/60">
          {station.cameras.map((cam) => (
            <CameraSnapshotPane
              key={cam.key}
              camera={cam}
              timestamp={timestamp}
              compactHeader={true}
            />
          ))}
        </div>
      ) : (
        singleCam && (
          <CameraSnapshotPane
            camera={singleCam}
            timestamp={timestamp}
            compactHeader={false}
          />
        )
      )}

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

export const TrafficMap: React.FC<TrafficMapProps> = ({
  basemap,
  showSpeedLayer,
  showCctvLayer,
  roadsData,
  speedData,
  cameras,
  onBasemapFallback,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const basemapGroupRef = useRef<L.LayerGroup | null>(null);
  const roadsCanvasRef = useRef<L.Canvas | null>(null);
  const roadsLayerRef = useRef<L.GeoJSON | null>(null);
  const roadPathsRef = useRef<Map<string, L.Path>>(new Map());
  const cctvGroupRef = useRef<L.LayerGroup | null>(null);

  const popupRef = useRef<L.Popup | null>(null);
  const popupNodeRef = useRef<HTMLDivElement | null>(null);
  const [selectedStation, setSelectedStation] = useState<CctvStation | null>(null);
  const [hoveredRoad, setHoveredRoad] = useState<HoveredRoad | null>(null);

  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;

  const speedDataRef = useRef(speedData);
  speedDataRef.current = speedData;

  const showCctvRef = useRef(showCctvLayer);
  showCctvRef.current = showCctvLayer;

  const onFallbackRef = useRef(onBasemapFallback);
  onFallbackRef.current = onBasemapFallback;

  const landsdErrorsRef = useRef(0);

  const stations = useMemo(() => groupBidirectionalCameras(cameras), [cameras]);

  const stationMapRef = useRef<Map<string, CctvStation>>(new Map());
  stationMapRef.current = useMemo(() => {
    const map = new Map<string, CctvStation>();
    for (const s of stations) {
      map.set(s.id, s);
    }
    return map;
  }, [stations]);

  // Build Supercluster index for grouped CCTV stations, aggregating total camera counts.
  const cctvClusterIndex = useMemo(() => {
    const index = new Supercluster<StationPointProps, StationClusterProps>({
      radius: 48,
      maxZoom: 14,
      map: (props) => ({ cameraCount: props.cameraCount }),
      reduce: (acc, props) => {
        acc.cameraCount += props.cameraCount;
      },
    });
    const points: Array<GeoJSON.Feature<GeoJSON.Point, StationPointProps>> = stations.map(
      (station) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [station.lon, station.lat],
        },
        properties: {
          stationId: station.id,
          cameraCount: station.cameras.length,
        },
      })
    );
    index.load(points);
    return index;
  }, [stations]);

  const cctvIndexRef = useRef(cctvClusterIndex);
  cctvIndexRef.current = cctvClusterIndex;

  const renderCctvMarkers = useCallback(() => {
    const map = mapRef.current;
    const group = cctvGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (!showCctvRef.current) return;

    const bounds = map.getBounds();
    const zoom = Math.round(map.getZoom());
    const clusters = cctvIndexRef.current.getClusters(
      [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()],
      zoom
    );

    for (const item of clusters) {
      const [lon, lat] = item.geometry.coordinates;
      const props = item.properties as unknown as Record<string, unknown>;
      const isCluster = Boolean(props.cluster);

      if (isCluster) {
        const count = Number(props.cameraCount ?? props.point_count ?? 0);
        const label = count >= 1000 ? `${(count / 1000).toFixed(1)}k` : String(count);
        const clusterId = Number(props.cluster_id);
        const marker = L.marker([lat, lon], {
          icon: createClusterIcon(count, label),
        });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          try {
            const expansionZoom = Math.min(
              cctvIndexRef.current.getClusterExpansionZoom(clusterId),
              17
            );
            map.flyTo([lat, lon], expansionZoom, { duration: 0.4 });
          } catch {
            map.flyTo([lat, lon], Math.min(map.getZoom() + 2, 17), { duration: 0.4 });
          }
        });
        marker.addTo(group);
      } else {
        const stationId = String(props.stationId ?? '');
        const station = stationMapRef.current.get(stationId);
        if (!station) continue;

        const marker = L.marker([lat, lon], {
          icon: station.isBidirectional
            ? createBidirectionalIcon(station.axis)
            : createCameraIcon(),
        });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (!popupNodeRef.current) return;
          setSelectedStation(station);
        });
        marker.addTo(group);
      }
    }
  }, []);

  // Initialize Leaflet map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: HK_CENTER,
      zoom: HK_DEFAULT_ZOOM,
      minZoom: 10,
      maxZoom: 18,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

    const roadsPane = map.createPane('roadsPane');
    roadsPane.style.zIndex = '410';

    roadsCanvasRef.current = L.canvas({ pane: 'roadsPane', padding: 0.5, tolerance: 6 });

    basemapGroupRef.current = L.layerGroup().addTo(map);
    cctvGroupRef.current = L.layerGroup().addTo(map);

    const popupContainer = document.createElement('div');
    popupNodeRef.current = popupContainer;

    map.on('popupclose', (e) => {
      if (e.popup === popupRef.current) {
        popupRef.current = null;
        setSelectedStation(null);
      }
    });

    map.on('moveend', renderCctvMarkers);

    map.on('zoomend', () => {
      const weight = getRoadWeight(map.getZoom());
      for (const path of roadPathsRef.current.values()) {
        path.setStyle({ weight });
      }
      renderCctvMarkers();
    });

    mapRef.current = map;
    setMapReady(true);

    return () => {
      popupRef.current = null;
      roadPathsRef.current.clear();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [renderCctvMarkers]);

  // Switch basemap layers cleanly (100% free, zero API key watermarks).
  useEffect(() => {
    const group = basemapGroupRef.current;
    if (!group || !mapReady) return;

    group.clearLayers();
    landsdErrorsRef.current = 0;

    if (basemap === 'landsd') {
      const osmFallback = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        zIndex: 1,
        attribution: '© OpenStreetMap contributors',
      });
      const landsdBase = L.tileLayer(
        'https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/basemap/WGS84/{z}/{x}/{y}.png',
        {
          bounds: [
            [22.12, 113.8],
            [22.62, 114.5],
          ],
          maxNativeZoom: 20,
          maxZoom: 18,
          zIndex: 2,
          attribution: '© 香港地政總署 Lands Department',
        }
      );
      const landsdLabel = L.tileLayer(
        'https://mapapi.hkmapservice.gov.hk/gs/api/v1.0.0/xyz/label/hk/tc/WGS84/{z}/{x}/{y}.png',
        {
          bounds: [
            [22.12, 113.8],
            [22.62, 114.5],
          ],
          maxNativeZoom: 20,
          maxZoom: 18,
          zIndex: 3,
        }
      );

      const handleTileError = () => {
        if (basemapRef.current !== 'landsd') return;
        landsdErrorsRef.current += 1;
        if (landsdErrorsRef.current >= 6) {
          landsdErrorsRef.current = 0;
          onFallbackRef.current?.();
        }
      };

      landsdBase.on('tileerror', handleTileError);
      landsdLabel.on('tileerror', handleTileError);

      osmFallback.addTo(group);
      landsdBase.addTo(group);
      landsdLabel.addTo(group);
    } else if (basemap === 'light') {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        zIndex: 1,
        attribution: '© OpenStreetMap contributors',
      }).addTo(group);
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        zIndex: 1,
        className: 'hk-dark-tiles',
        attribution: '© OpenStreetMap contributors',
      }).addTo(group);
    }
  }, [basemap, mapReady]);

  // Build / rebuild road speed GeoJSON layer on Canvas when roadsData loads.
  useEffect(() => {
    const map = mapRef.current;
    const renderer = roadsCanvasRef.current;
    if (!map || !mapReady || !renderer) return;

    if (roadsLayerRef.current) {
      map.removeLayer(roadsLayerRef.current);
      roadsLayerRef.current = null;
    }
    roadPathsRef.current.clear();

    if (!roadsData) return;

    const initialWeight = getRoadWeight(map.getZoom());
    const segments = speedDataRef.current?.segments ?? {};

    const layer = L.geoJSON(roadsData as unknown as GeoJSON.GeoJsonObject, {
      pane: 'roadsPane',
      renderer,
      style: (feature) => {
        const roadFeature = feature as unknown as RoadFeature | undefined;
        const routeId = String(roadFeature?.properties?.ROUTE_ID ?? roadFeature?.id ?? '');
        const seg = segments[routeId];
        return {
          color: getSpeedColor(seg?.speed, Boolean(seg?.valid)),
          weight: initialWeight,
          opacity: 0.9,
          lineCap: 'round',
          lineJoin: 'round',
        };
      },
      onEachFeature: (feature, pathLayer) => {
        const roadFeature = feature as unknown as RoadFeature;
        const routeId = String(roadFeature.properties?.ROUTE_ID ?? roadFeature.id ?? '');
        const nameTc = String(roadFeature.properties?.ROAD_NAME_TC ?? '');
        const nameEn = String(roadFeature.properties?.ROAD_NAME_EN ?? '');

        if (routeId) {
          roadPathsRef.current.set(routeId, pathLayer as L.Path);
        }

        const updateTooltip = (e: L.LeafletMouseEvent) => {
          const seg = speedDataRef.current?.segments?.[routeId];
          setHoveredRoad({
            routeId,
            nameTc,
            nameEn,
            speed: seg ? seg.speed : null,
            valid: Boolean(seg?.valid),
            x: e.containerPoint.x,
            y: e.containerPoint.y,
          });
        };

        pathLayer.on('mouseover', (e) => {
          map.getContainer().style.cursor = 'pointer';
          updateTooltip(e as L.LeafletMouseEvent);
        });

        pathLayer.on('mousemove', (e) => {
          updateTooltip(e as L.LeafletMouseEvent);
        });

        pathLayer.on('mouseout', () => {
          map.getContainer().style.cursor = '';
          setHoveredRoad(null);
        });

        pathLayer.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          updateTooltip(e as L.LeafletMouseEvent);
        });
      },
    } as L.GeoJSONOptions);

    if (showSpeedLayer) {
      layer.addTo(map);
    }
    roadsLayerRef.current = layer;
  }, [roadsData, mapReady]);

  // Update speed colors in-place when speedData refreshes.
  useEffect(() => {
    if (!mapReady || !roadsData) return;
    const segments = speedData?.segments ?? {};
    for (const [routeId, path] of roadPathsRef.current.entries()) {
      const seg = segments[routeId];
      path.setStyle({
        color: getSpeedColor(seg?.speed, Boolean(seg?.valid)),
      });
    }
  }, [roadsData, speedData, mapReady]);

  // Toggle speed & CCTV layer visibility.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const roadsLayer = roadsLayerRef.current;
    if (roadsLayer) {
      if (showSpeedLayer && !map.hasLayer(roadsLayer)) {
        roadsLayer.addTo(map);
      } else if (!showSpeedLayer && map.hasLayer(roadsLayer)) {
        map.removeLayer(roadsLayer);
        setHoveredRoad(null);
      }
    }

    if (!showCctvLayer && popupRef.current) {
      map.closePopup(popupRef.current);
      popupRef.current = null;
      setSelectedStation(null);
    }
    renderCctvMarkers();
  }, [showSpeedLayer, showCctvLayer, mapReady, renderCctvMarkers]);

  // Re-render CCTV clusters when stations update.
  useEffect(() => {
    if (!mapReady) return;
    renderCctvMarkers();
  }, [cctvClusterIndex, mapReady, renderCctvMarkers]);

  // Manage Leaflet popup lifecycle AFTER React commits <CctvPopupCard /> into popupNodeRef.
  useLayoutEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const prevPopup = popupRef.current;
    if (prevPopup) {
      popupRef.current = null;
      map.closePopup(prevPopup);
    }

    const container = popupNodeRef.current;
    if (!selectedStation || !container) return;

    const isDesktop = window.innerWidth >= 768;
    const popup = L.popup({
      maxWidth: selectedStation.isBidirectional ? 560 : 300,
      minWidth: selectedStation.isBidirectional ? 300 : 288,
      offset: L.point(0, -4),
      autoPanPaddingTopLeft: isDesktop ? L.point(320, 76) : L.point(16, 68),
      autoPanPaddingBottomRight: isDesktop ? L.point(340, 48) : L.point(16, 84),
      className: 'hk-cctv-popup',
      closeButton: true,
    })
      .setLatLng([selectedStation.lat, selectedStation.lon])
      .setContent(container)
      .openOn(map);

    popupRef.current = popup;
    popup.update();

    const rafId = window.requestAnimationFrame(() => {
      if (popupRef.current === popup) {
        popup.update();
      }
    });

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (popupRef.current === popup) {
              popup.update();
            }
          })
        : null;
    observer?.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [selectedStation, mapReady]);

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

      {selectedStation &&
        popupNodeRef.current &&
        createPortal(<CctvPopupCard station={selectedStation} />, popupNodeRef.current)}
    </div>
  );
};
