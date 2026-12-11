import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Layers, Map as MapIcon, Route as RouteIcon } from 'lucide-react';
import { LayerControls } from './components/LayerControls';
import { TdasRoutePanel } from './components/TdasRoutePanel';
import { TrafficMap } from './components/TrafficMap';
import { TrafficNewsPanel } from './components/TrafficNewsPanel';
import {
  fetchCctvCameras,
  fetchRoadNetwork,
  fetchTdasRoute,
  fetchTrafficNews,
  fetchTrafficSpeed,
} from './services/api';
import type {
  BasemapTheme,
  CctvCamera,
  DepartInMinutes,
  PickTarget,
  RoadFeatureCollection,
  TdasRouteResponse,
  TrafficNewsItem,
  TrafficSpeedResponse,
  TunnelCode,
  Wgs84Point,
} from './types/traffic';

const SPEED_REFRESH_SECONDS = 120;

type MobileTab = 'map' | 'layers' | 'route' | 'news';

export function App() {
  const [basemap, setBasemap] = useState<BasemapTheme>('landsd');
  const [basemapNotice, setBasemapNotice] = useState<string | null>(null);
  const [showSpeedLayer, setShowSpeedLayer] = useState(true);
  const [showCctvLayer, setShowCctvLayer] = useState(true);

  const [roadsData, setRoadsData] = useState<RoadFeatureCollection | null>(null);
  const [cameras, setCameras] = useState<CctvCamera[]>([]);
  const [staticDataError, setStaticDataError] = useState<string | null>(null);

  const [speedData, setSpeedData] = useState<TrafficSpeedResponse | null>(null);
  const [speedLoading, setSpeedLoading] = useState(false);
  const [speedError, setSpeedError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(SPEED_REFRESH_SECONDS);

  const [newsItems, setNewsItems] = useState<TrafficNewsItem[]>([]);
  const [newsUpdatedAt, setNewsUpdatedAt] = useState<string | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [newsOpen, setNewsOpen] = useState(true);

  const [origin, setOrigin] = useState<Wgs84Point | null>(null);
  const [destination, setDestination] = useState<Wgs84Point | null>(null);
  const [pickTarget, setPickTarget] = useState<PickTarget>(null);
  const [departIn, setDepartIn] = useState<DepartInMinutes>(0);
  const [routeType, setRouteType] = useState<'ST' | 'SD'>('ST');
  const [forcedTunnel, setForcedTunnel] = useState<TunnelCode | ''>('');
  const [routeResult, setRouteResult] = useState<TdasRouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileTab>('map');

  const routeAbortRef = useRef<AbortController | null>(null);

  // Load static road network and CCTV cameras once on mount.
  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([
      fetchRoadNetwork(controller.signal),
      fetchCctvCameras(controller.signal),
    ]).then(([roadsRes, cctvRes]) => {
      const errors: string[] = [];
      if (roadsRes.status === 'fulfilled') {
        setRoadsData(roadsRes.value);
      } else if (!controller.signal.aborted) {
        errors.push(`道路幾何: ${roadsRes.reason instanceof Error ? roadsRes.reason.message : '載入失敗'}`);
      }

      if (cctvRes.status === 'fulfilled') {
        setCameras(cctvRes.value);
      } else if (!controller.signal.aborted) {
        errors.push(`CCTV: ${cctvRes.reason instanceof Error ? cctvRes.reason.message : '載入失敗'}`);
      }

      if (errors.length > 0) {
        setStaticDataError(errors.join(' | '));
      }
    });

    return () => controller.abort();
  }, []);

  const loadTrafficSpeed = useCallback(async () => {
    setSpeedLoading(true);
    try {
      const data = await fetchTrafficSpeed();
      setSpeedData(data);
      setSpeedError(null);
      setCountdown(SPEED_REFRESH_SECONDS);
    } catch (err) {
      setSpeedError(err instanceof Error ? err.message : '無法獲取車速數據');
    } finally {
      setSpeedLoading(false);
    }
  }, []);

  const loadTrafficNews = useCallback(async () => {
    setNewsLoading(true);
    try {
      const data = await fetchTrafficNews();
      setNewsItems(data.items ?? []);
      setNewsUpdatedAt(data.updatedAt ?? null);
      setNewsError(null);
    } catch (err) {
      setNewsError(err instanceof Error ? err.message : '無法獲取交通消息');
    } finally {
      setNewsLoading(false);
    }
  }, []);

  // Initial fetch + 120s auto-refresh loop for traffic speed & news.
  useEffect(() => {
    void loadTrafficSpeed();
    void loadTrafficNews();
  }, [loadTrafficSpeed, loadTrafficNews]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void loadTrafficSpeed();
          return SPEED_REFRESH_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loadTrafficSpeed]);

  const handlePickCoordinate = useCallback(
    (target: 'origin' | 'destination', point: Wgs84Point) => {
      if (target === 'origin') {
        setOrigin(point);
        setPickTarget((prev) => (prev === 'origin' && !destination ? 'destination' : null));
      } else {
        setDestination(point);
        setPickTarget(null);
      }
      setRouteError(null);
    },
    [destination]
  );

  const handleSetEndpoints = useCallback(
    (nextOrigin: Wgs84Point | null, nextDest: Wgs84Point | null) => {
      setOrigin(nextOrigin);
      setDestination(nextDest);
      setRouteError(null);
      if (!nextOrigin || !nextDest) {
        setRouteResult(null);
      }
    },
    []
  );

  const handleCalculateRoute = useCallback(
    async (overrideTunnel?: TunnelCode | '') => {
      if (!origin || !destination) return;

      routeAbortRef.current?.abort();
      const controller = new AbortController();
      routeAbortRef.current = controller;

      const tunnelToUse = overrideTunnel !== undefined ? overrideTunnel : forcedTunnel;
      setRouteLoading(true);
      setRouteError(null);

      try {
        const res = await fetchTdasRoute(
          {
            start: origin,
            end: destination,
            departIn,
            lang: 'tc',
            type: routeType,
            ...(tunnelToUse ? { tunnel: tunnelToUse } : {}),
          },
          controller.signal
        );
        setRouteResult(res);
      } catch (err) {
        if (controller.signal.aborted) return;
        setRouteError(err instanceof Error ? err.message : '路線計算失敗');
      } finally {
        if (!controller.signal.aborted) {
          setRouteLoading(false);
        }
      }
    },
    [origin, destination, departIn, routeType, forcedTunnel]
  );

  const handleBasemapFallback = useCallback(() => {
    setBasemap('light');
    setBasemapNotice('地政總署底圖暫未能連線，已自動切換至 OpenStreetMap 淺色底圖');
    window.setTimeout(() => setBasemapNotice(null), 6000);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 text-slate-100 select-none">
      {/* Fullscreen Map */}
      <TrafficMap
        basemap={basemap}
        showSpeedLayer={showSpeedLayer}
        showCctvLayer={showCctvLayer}
        roadsData={roadsData}
        speedData={speedData}
        cameras={cameras}
        origin={origin}
        destination={destination}
        pickTarget={pickTarget}
        tdasRoute={routeResult}
        onPickCoordinate={handlePickCoordinate}
        onBasemapFallback={handleBasemapFallback}
      />

      {/* Top center title & notices */}
      <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 max-w-[92vw]">
        <div className="pointer-events-auto px-4 py-1.5 rounded-full bg-slate-900/95 border border-slate-700/80 shadow-xl backdrop-blur-md flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <h1 className="text-xs sm:text-sm font-bold tracking-wide text-white whitespace-nowrap">
            香港實時交通地圖
          </h1>
          <span className="hidden sm:inline text-xs text-slate-400 font-medium">
            HK Live Traffic
          </span>
        </div>

        {staticDataError && (
          <div className="pointer-events-auto px-3 py-1.5 rounded-lg bg-amber-950/90 border border-amber-500/40 text-[11px] text-amber-200 shadow-lg backdrop-blur-md">
            靜態數據提示: {staticDataError}
          </div>
        )}

        {basemapNotice && (
          <div className="pointer-events-auto px-3 py-1.5 rounded-lg bg-sky-950/90 border border-sky-500/40 text-[11px] text-sky-200 shadow-lg backdrop-blur-md">
            {basemapNotice}
          </div>
        )}

        {pickTarget && (
          <div className="pointer-events-none px-4 py-2 rounded-full bg-sky-600/95 text-white text-xs font-medium shadow-xl border border-sky-400/50 backdrop-blur-md text-center">
            {pickTarget === 'origin'
              ? '請點擊地圖選擇【起點】Click map to set Origin'
              : '請點擊地圖選擇【目的地】Click map to set Destination'}
          </div>
        )}
      </div>

      {/* Desktop Left Stack: LayerControls + TdasRoutePanel */}
      <div className="hidden md:flex fixed top-4 left-4 bottom-10 z-20 flex-col gap-3 pointer-events-none">
        <div className="pointer-events-auto">
          <LayerControls
            basemap={basemap}
            onBasemapChange={setBasemap}
            showSpeedLayer={showSpeedLayer}
            onToggleSpeedLayer={() => setShowSpeedLayer((v) => !v)}
            showCctvLayer={showCctvLayer}
            onToggleCctvLayer={() => setShowCctvLayer((v) => !v)}
            lastUpdated={speedData?.updatedAt ?? null}
            countdownSeconds={countdown}
            isRefreshing={speedLoading}
            onManualRefresh={() => void loadTrafficSpeed()}
            roadCount={roadsData?.features.length ?? 0}
            cctvCount={cameras.length}
            speedError={speedError}
          />
        </div>

        <div className="pointer-events-auto min-h-0 flex-1 flex flex-col">
          <TdasRoutePanel
            origin={origin}
            destination={destination}
            pickTarget={pickTarget}
            onSetPickTarget={setPickTarget}
            onSetEndpoints={handleSetEndpoints}
            departIn={departIn}
            onDepartInChange={setDepartIn}
            routeType={routeType}
            onRouteTypeChange={setRouteType}
            forcedTunnel={forcedTunnel}
            onForcedTunnelChange={setForcedTunnel}
            routeResult={routeResult}
            isLoading={routeLoading}
            error={routeError}
            onCalculateRoute={handleCalculateRoute}
          />
        </div>
      </div>

      {/* Desktop Right Panel: TrafficNewsPanel */}
      <div className="hidden md:block fixed top-4 right-4 z-20">
        <TrafficNewsPanel
          items={newsItems}
          updatedAt={newsUpdatedAt}
          isLoading={newsLoading}
          error={newsError}
          onRefresh={() => void loadTrafficNews()}
          isOpen={newsOpen}
          onToggleOpen={() => setNewsOpen((v) => !v)}
        />
      </div>

      {/* Mobile Active Panel Drawer */}
      {mobileTab !== 'map' && (
        <div className="md:hidden fixed inset-x-3 bottom-16 z-20 flex justify-center pointer-events-none">
          <div className="pointer-events-auto">
            {mobileTab === 'layers' && (
              <LayerControls
                basemap={basemap}
                onBasemapChange={setBasemap}
                showSpeedLayer={showSpeedLayer}
                onToggleSpeedLayer={() => setShowSpeedLayer((v) => !v)}
                showCctvLayer={showCctvLayer}
                onToggleCctvLayer={() => setShowCctvLayer((v) => !v)}
                lastUpdated={speedData?.updatedAt ?? null}
                countdownSeconds={countdown}
                isRefreshing={speedLoading}
                onManualRefresh={() => void loadTrafficSpeed()}
                roadCount={roadsData?.features.length ?? 0}
                cctvCount={cameras.length}
                speedError={speedError}
              />
            )}
            {mobileTab === 'route' && (
              <TdasRoutePanel
                origin={origin}
                destination={destination}
                pickTarget={pickTarget}
                onSetPickTarget={(target) => {
                  setPickTarget(target);
                  if (target) setMobileTab('map');
                }}
                onSetEndpoints={handleSetEndpoints}
                departIn={departIn}
                onDepartInChange={setDepartIn}
                routeType={routeType}
                onRouteTypeChange={setRouteType}
                forcedTunnel={forcedTunnel}
                onForcedTunnelChange={setForcedTunnel}
                routeResult={routeResult}
                isLoading={routeLoading}
                error={routeError}
                onCalculateRoute={handleCalculateRoute}
              />
            )}
            {mobileTab === 'news' && (
              <TrafficNewsPanel
                items={newsItems}
                updatedAt={newsUpdatedAt}
                isLoading={newsLoading}
                error={newsError}
                onRefresh={() => void loadTrafficNews()}
                isOpen={true}
                onToggleOpen={() => setMobileTab('map')}
              />
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Dock */}
      <nav className="md:hidden fixed bottom-3 inset-x-3 z-30 grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md">
        {(
          [
            { id: 'map', label: '地圖 Map', icon: MapIcon },
            { id: 'layers', label: '圖層 Layers', icon: Layers },
            { id: 'route', label: '路線 Route', icon: RouteIcon },
            { id: 'news', label: '消息 News', icon: AlertTriangle },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-lg text-[10px] font-medium transition-colors ${
                active
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
