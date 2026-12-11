import React, { useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Layers,
  Map as MapIcon,
  RefreshCw,
} from 'lucide-react';
import type { BasemapTheme } from '../types/traffic';

interface LayerControlsProps {
  basemap: BasemapTheme;
  onBasemapChange: (theme: BasemapTheme) => void;
  showSpeedLayer: boolean;
  onToggleSpeedLayer: () => void;
  showCctvLayer: boolean;
  onToggleCctvLayer: () => void;
  lastUpdated: string | null;
  countdownSeconds: number;
  isRefreshing: boolean;
  onManualRefresh: () => void;
  roadCount: number;
  cctvCount: number;
  bidirectionalCount?: number;
  speedError: string | null;
}

const BASEMAP_OPTIONS: Array<{ id: BasemapTheme; labelTc: string; labelEn: string }> = [
  { id: 'dark', labelTc: '深色', labelEn: 'Dark' },
  { id: 'light', labelTc: '淺色', labelEn: 'Light' },
  { id: 'landsd', labelTc: '地政總署', labelEn: 'LandsD' },
];

const SPEED_LEGEND = [
  { color: '#22c55e', labelTc: '暢順', range: '≥ 40 km/h' },
  { color: '#eab308', labelTc: '緩慢', range: '20–39 km/h' },
  { color: '#ef4444', labelTc: '擠塞', range: '< 20 km/h' },
  { color: '#94a3b8', labelTc: '無數據', range: 'N/A' },
];

function formatUpdatedTime(iso: string | null): string {
  if (!iso) return '尚未更新 Not loaded';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString('zh-HK', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const LayerControls: React.FC<LayerControlsProps> = ({
  basemap,
  onBasemapChange,
  showSpeedLayer,
  onToggleSpeedLayer,
  showCctvLayer,
  onToggleCctvLayer,
  lastUpdated,
  countdownSeconds,
  isRefreshing,
  onManualRefresh,
  roadCount,
  cctvCount,
  bidirectionalCount = 0,
  speedError,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="w-72 max-w-[calc(100vw-1.5rem)] rounded-xl bg-slate-900/95 border border-slate-700/75 shadow-2xl backdrop-blur-md text-slate-100 overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800/90">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold tracking-wide">
            圖層控制 Layers
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label={collapsed ? 'Expand layer controls' : 'Collapse layer controls'}
        >
          {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <div className="p-3.5 space-y-3.5 text-xs">
          {/* Layer toggles */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={onToggleSpeedLayer}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border transition-colors ${
                showSpeedLayer
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-slate-800/60 border-slate-700/60 text-slate-400'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <Activity className="w-3.5 h-3.5" />
                行車速度 Traffic Speed
              </span>
              <span className="text-[11px] font-mono opacity-80">
                {roadCount > 0 ? roadCount.toLocaleString() : '—'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleCctvLayer}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border transition-colors ${
                showCctvLayer
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                  : 'bg-slate-800/60 border-slate-700/60 text-slate-400'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <Camera className="w-3.5 h-3.5" />
                交通快拍 CCTV Cameras
              </span>
              <span className="text-[11px] font-mono opacity-80">
                {cctvCount > 0 ? cctvCount.toLocaleString() : '—'}
              </span>
            </button>

            {showCctvLayer && bidirectionalCount > 0 && (
              <div className="flex items-center justify-between px-2 py-1 rounded-md bg-slate-800/50 text-[10px] text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 border border-white inline-block" />
                  單向鏡頭
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-violet-600 border border-violet-100 text-[9px] text-white inline-flex items-center justify-center font-bold">
                    ⇄
                  </span>
                  來回線雙鏡頭 ({bidirectionalCount} 組)
                </span>
              </div>
            )}
          </div>

          {/* Basemap switcher */}
          <div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1.5">
              <MapIcon className="w-3.5 h-3.5" />
              <span>底圖風格 Basemap</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {BASEMAP_OPTIONS.map((opt) => {
                const active = basemap === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onBasemapChange(opt.id)}
                    className={`px-2 py-1.5 rounded-lg border text-center transition-colors ${
                      active
                        ? 'bg-sky-500/25 border-sky-400/60 text-white font-semibold'
                        : 'bg-slate-800/60 border-slate-700/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="text-[11px] leading-tight">{opt.labelTc}</div>
                    <div className="text-[10px] text-slate-400 leading-tight">{opt.labelEn}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Speed Legend */}
          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">車速圖例 Speed Legend</div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {SPEED_LEGEND.map((item) => (
                <div key={item.range} className="flex items-center gap-1.5 text-[11px]">
                  <span
                    className="w-3 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-slate-200">{item.labelTc}</span>
                  <span className="text-slate-400 font-mono text-[10px]">{item.range}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Refresh & status */}
          <div className="pt-2 border-t border-slate-800/90 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-300 truncate">
                更新: {formatUpdatedTime(lastUpdated)}
              </div>
              <div className="text-[10px] text-slate-400">
                下次更新 Next: {countdownSeconds}s
              </div>
            </div>
            <button
              type="button"
              onClick={onManualRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-medium text-slate-100 transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              刷新
            </button>
          </div>

          {speedError && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-snug">
              車速API提示: {speedError}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
