import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Clock,
  Compass,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Trash2,
} from 'lucide-react';
import type {
  DepartInMinutes,
  PickTarget,
  TdasRouteResponse,
  TunnelCode,
  Wgs84Point,
} from '../types/traffic';

interface TdasRoutePanelProps {
  origin: Wgs84Point | null;
  destination: Wgs84Point | null;
  pickTarget: PickTarget;
  onSetPickTarget: (target: PickTarget) => void;
  onSetEndpoints: (origin: Wgs84Point | null, destination: Wgs84Point | null) => void;
  departIn: DepartInMinutes;
  onDepartInChange: (value: DepartInMinutes) => void;
  routeType: 'ST' | 'SD';
  onRouteTypeChange: (value: 'ST' | 'SD') => void;
  forcedTunnel: TunnelCode | '';
  onForcedTunnelChange: (value: TunnelCode | '') => void;
  routeResult: TdasRouteResponse | null;
  isLoading: boolean;
  error: string | null;
  onCalculateRoute: (overrideTunnel?: TunnelCode | '') => void;
}

const DEPART_OPTIONS: DepartInMinutes[] = [0, 15, 30, 45, 60, 75, 90];

interface RoutePreset {
  id: string;
  labelTc: string;
  labelEn: string;
  origin: Wgs84Point;
  destination: Wgs84Point;
}

const ROUTE_PRESETS: RoutePreset[] = [
  {
    id: 'tm-central',
    labelTc: '屯門 → 中環',
    labelEn: 'Tuen Mun → Central',
    origin: { lat: 22.3916, long: 113.9765, buffer: 100 },
    destination: { lat: 22.2819, long: 114.1585, buffer: 100 },
  },
  {
    id: 'st-tst',
    labelTc: '沙田 → 尖沙咀',
    labelEn: 'Sha Tin → TST',
    origin: { lat: 22.3814, long: 114.1883, buffer: 100 },
    destination: { lat: 22.2988, long: 114.1722, buffer: 100 },
  },
  {
    id: 'tko-admiralty',
    labelTc: '將軍澳 → 金鐘',
    labelEn: 'Tseung Kwan O → Admiralty',
    origin: { lat: 22.3074, long: 114.2597, buffer: 100 },
    destination: { lat: 22.2793, long: 114.1646, buffer: 100 },
  },
];

const TUNNEL_META: Record<
  TunnelCode,
  { code: string; nameTc: string; nameEn: string; accent: string }
> = {
  cht: {
    code: 'CHT',
    nameTc: '紅磡海底隧道',
    nameEn: 'Cross-Harbour Tunnel',
    accent: 'border-rose-500/40',
  },
  eht: {
    code: 'EHT',
    nameTc: '東區海底隧道',
    nameEn: 'Eastern Harbour Crossing',
    accent: 'border-emerald-500/40',
  },
  wht: {
    code: 'WHT',
    nameTc: '西區海底隧道',
    nameEn: 'Western Harbour Crossing',
    accent: 'border-sky-500/40',
  },
};

function formatCoord(pt: Wgs84Point | null): string {
  if (!pt) return '未選擇 Not set';
  return `${pt.lat.toFixed(4)}, ${pt.long.toFixed(4)}`;
}

function getActiveTunnel(res: TdasRouteResponse | null): TunnelCode | null {
  if (!res) return null;
  if (res.cht) return 'cht';
  if (res.eht) return 'eht';
  if (res.wht) return 'wht';
  return null;
}

export const TdasRoutePanel: React.FC<TdasRoutePanelProps> = ({
  origin,
  destination,
  pickTarget,
  onSetPickTarget,
  onSetEndpoints,
  departIn,
  onDepartInChange,
  routeType,
  onRouteTypeChange,
  forcedTunnel,
  onForcedTunnelChange,
  routeResult,
  isLoading,
  error,
  onCalculateRoute,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const activeTunnel = getActiveTunnel(routeResult);

  // Build unified tunnel comparison cards when crossing harbour.
  const tunnelCards = (() => {
    if (!routeResult) return [];
    const cards: Array<{
      name: TunnelCode;
      eta: string;
      distU: string;
      isActive: boolean;
    }> = [];

    if (activeTunnel) {
      cards.push({
        name: activeTunnel,
        eta: routeResult.eta,
        distU: routeResult.distU,
        isActive: true,
      });
    }

    for (const alt of routeResult.ar ?? []) {
      if (!cards.some((c) => c.name === alt.name)) {
        cards.push({
          name: alt.name,
          eta: alt.eta,
          distU: alt.distU,
          isActive: false,
        });
      }
    }

    const order: TunnelCode[] = ['wht', 'cht', 'eht'];
    return cards.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  })();

  const handleSwap = () => {
    if (!origin && !destination) return;
    onSetEndpoints(destination, origin);
  };

  return (
    <section className="w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] max-h-[75vh] md:max-h-[calc(100vh-5rem)] flex flex-col rounded-xl bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md text-slate-100 overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 border-b border-slate-800 text-left hover:bg-slate-800/40 transition-colors"
      >
        <div className="flex items-center gap-2">
          <RouteIcon className="w-4 h-4 text-sky-400 shrink-0" />
          <div>
            <h2 className="text-xs font-semibold text-white">
              行車時間及三隧比較 TDAS Route
            </h2>
            <p className="text-[10px] text-slate-400">
              運輸署 TDAS 預計行車時間與過海隧道預測
            </p>
          </div>
        </div>
        <span className="text-[11px] text-slate-400">{collapsed ? '展開' : '收起'}</span>
      </button>

      {!collapsed && (
        <div className="flex-1 overflow-y-auto panel-scroll p-3.5 space-y-3.5 text-xs">
          {/* Quick Presets */}
          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">熱門路線 Quick Presets</div>
            <div className="flex flex-wrap gap-1.5">
              {ROUTE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onSetPickTarget(null);
                    onSetEndpoints(preset.origin, preset.destination);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-[11px] text-slate-200 transition-colors"
                  title={preset.labelEn}
                >
                  {preset.labelTc}
                </button>
              ))}
            </div>
          </div>

          {/* Origin & Destination pickers */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onSetPickTarget(pickTarget === 'origin' ? null : 'origin')
                }
                className={`flex-1 flex items-center justify-between px-2.5 py-2 rounded-lg border text-left transition-colors ${
                  pickTarget === 'origin'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    起
                  </span>
                  <span className="truncate font-mono text-[11px]">{formatCoord(origin)}</span>
                </span>
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />
              </button>

              <button
                type="button"
                onClick={handleSwap}
                disabled={!origin && !destination}
                className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 border border-slate-700/70 text-slate-300"
                title="Swap Origin & Destination"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onSetPickTarget(pickTarget === 'destination' ? null : 'destination')
                }
                className={`flex-1 flex items-center justify-between px-2.5 py-2 rounded-lg border text-left transition-colors ${
                  pickTarget === 'destination'
                    ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-200'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    終
                  </span>
                  <span className="truncate font-mono text-[11px]">
                    {formatCoord(destination)}
                  </span>
                </span>
                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 ml-1" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onSetPickTarget(null);
                  onSetEndpoints(null, null);
                }}
                disabled={!origin && !destination}
                className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 border border-slate-700/70 text-slate-300"
                title="Clear markers"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* DepartIn selector */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                出發時間 Depart In
              </span>
              <span className="font-semibold text-sky-300">
                {departIn === 0 ? '即時 Now' : `+${departIn} 分鐘 mins`}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {DEPART_OPTIONS.map((mins) => {
                const active = departIn === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onDepartInChange(mins)}
                    className={`py-1.5 rounded-md font-mono text-[11px] border transition-colors ${
                      active
                        ? 'bg-sky-500/25 border-sky-400/70 text-white font-semibold'
                        : 'bg-slate-800/60 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {mins === 0 ? '0m' : `${mins}`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Route Type & Tunnel Preference */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                路線偏好 Preference
              </label>
              <select
                value={routeType}
                onChange={(e) => onRouteTypeChange(e.target.value as 'ST' | 'SD')}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
              >
                <option value="ST">最快時間 Shortest Time</option>
                <option value="SD">最短距離 Shortest Dist</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                指定隧道 Tunnel
              </label>
              <select
                value={forcedTunnel}
                onChange={(e) => onForcedTunnelChange(e.target.value as TunnelCode | '')}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-sky-500"
              >
                <option value="">自動推薦 Auto</option>
                <option value="wht">西隧 WHT</option>
                <option value="cht">紅隧 CHT</option>
                <option value="eht">東隧 EHT</option>
              </select>
            </div>
          </div>

          {/* Calculate Action */}
          <button
            type="button"
            onClick={() => onCalculateRoute()}
            disabled={!origin || !destination || isLoading}
            className="w-full py-2.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors shadow-lg"
          >
            <Navigation className="w-3.5 h-3.5" />
            {isLoading ? '計算路線中 Calculating...' : '預測行車時間 Calculate Route'}
          </button>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200 leading-snug">
              {error}
            </div>
          )}

          {/* Results */}
          {routeResult && (
            <div className="space-y-3 pt-1">
              {/* Summary stats */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <div className="text-[10px] text-slate-400">預計時間 ETA</div>
                  <div className="text-sm font-bold text-sky-300 mt-0.5 font-mono">
                    {routeResult.eta}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <div className="text-[10px] text-slate-400">距離 Distance</div>
                  <div className="text-sm font-bold text-white mt-0.5 font-mono">
                    {routeResult.distU}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <div className="text-[10px] text-slate-400">平均車速 Speed</div>
                  <div className="text-sm font-bold text-emerald-300 mt-0.5 font-mono">
                    {routeResult.jSpeed}
                  </div>
                </div>
              </div>

              {/* Active Tunnel badge */}
              {activeTunnel && (
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-500/35 text-xs">
                  <span className="flex items-center gap-1.5 text-sky-200">
                    <Compass className="w-3.5 h-3.5" />
                    使用隧道 Active Tunnel
                  </span>
                  <span className="font-semibold text-white">
                    {TUNNEL_META[activeTunnel].nameTc} ({TUNNEL_META[activeTunnel].code})
                  </span>
                </div>
              )}

              {/* 3-Tunnel Comparison Cards */}
              {tunnelCards.length > 0 && (
                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">
                    過海隧道比較 Cross-Harbour Comparison
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {tunnelCards.map((card) => {
                      const meta = TUNNEL_META[card.name];
                      return (
                        <button
                          key={card.name}
                          type="button"
                          onClick={() => {
                            onForcedTunnelChange(card.name);
                            onCalculateRoute(card.name);
                          }}
                          className={`p-2 rounded-lg border text-left transition-colors ${
                            card.isActive
                              ? `bg-sky-500/20 ${meta.accent} ring-1 ring-sky-400/50`
                              : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                          }`}
                          title={`Switch to ${meta.nameEn}`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-slate-300">
                              {meta.code}
                            </span>
                            {card.isActive && (
                              <span className="text-[9px] px-1 py-0.2 rounded bg-sky-500/30 text-sky-200">
                                選用
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-medium text-white truncate mt-0.5">
                            {meta.nameTc.replace('隧道', '').replace('海底', '隧')}
                          </div>
                          <div className="text-xs font-bold font-mono text-sky-300 mt-1">
                            {card.eta}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {card.distU}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
