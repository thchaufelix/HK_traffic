import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, RefreshCw, X } from 'lucide-react';
import type { RegionCode, TrafficNewsItem } from '../types/traffic';

interface TrafficNewsPanelProps {
  items: TrafficNewsItem[];
  updatedAt: string | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  isOpen: boolean;
  onToggleOpen: () => void;
}

const REGION_TABS: Array<{ id: RegionCode; labelTc: string; labelEn: string }> = [
  { id: 'ALL', labelTc: '全部', labelEn: 'All' },
  { id: 'HKI', labelTc: '港島', labelEn: 'HKI' },
  { id: 'KLN', labelTc: '九龍', labelEn: 'KLN' },
  { id: 'NT', labelTc: '新界', labelEn: 'NT' },
];

const REGION_BADGE: Record<string, string> = {
  HKI: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  KLN: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  NT: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  ALL: 'bg-slate-600/30 text-slate-300 border-slate-500/40',
};

const REGION_LABEL: Record<string, string> = {
  HKI: '港島 HKI',
  KLN: '九龍 KLN',
  NT: '新界 NT',
  ALL: '全港 ALL',
};

export const TrafficNewsPanel: React.FC<TrafficNewsPanelProps> = ({
  items,
  updatedAt,
  isLoading,
  error,
  onRefresh,
  isOpen,
  onToggleOpen,
}) => {
  const [regionFilter, setRegionFilter] = useState<RegionCode>('ALL');

  const filteredItems = useMemo(() => {
    if (regionFilter === 'ALL') return items;
    return items.filter((item) => item.region === regionFilter || item.region === 'ALL');
  }, [items, regionFilter]);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900/95 hover:bg-slate-800 border border-slate-700/80 shadow-xl backdrop-blur-md text-xs font-semibold text-slate-100 transition-colors"
      >
        <AlertTriangle className="w-4 h-4 text-amber-400" />
        <span>特別交通消息 News</span>
        {items.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[10px]">
            {items.length}
          </span>
        )}
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
      </button>
    );
  }

  return (
    <aside className="w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] max-h-[75vh] md:max-h-[calc(100vh-5rem)] flex flex-col rounded-xl bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md text-slate-100 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <h2 className="text-xs font-semibold text-white">
              特別交通消息 Special Traffic News
            </h2>
            {updatedAt && (
              <p className="text-[10px] text-slate-400">
                更新:{' '}
                {new Date(updatedAt).toLocaleTimeString('zh-HK', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
            title="Refresh traffic news"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title="Collapse traffic news"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Region Filter */}
      <div className="grid grid-cols-4 gap-1 p-2 border-b border-slate-800/90 bg-slate-950/50">
        {REGION_TABS.map((tab) => {
          const active = regionFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRegionFilter(tab.id)}
              className={`py-1.5 px-1 rounded-lg text-center transition-colors ${
                active
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-200 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
              }`}
            >
              <div className="text-[11px] leading-tight">{tab.labelTc}</div>
              <div className="text-[10px] opacity-75 leading-tight">{tab.labelEn}</div>
            </button>
          );
        })}
      </div>

      {/* News List */}
      <div className="flex-1 overflow-y-auto panel-scroll p-3 space-y-2.5">
        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
            未能載入特別交通消息 ({error})
          </div>
        )}

        {!error && isLoading && items.length === 0 && (
          <div className="py-8 text-center text-xs text-slate-400">
            載入特別交通消息中... Loading news...
          </div>
        )}

        {!error && !isLoading && filteredItems.length === 0 && (
          <div className="py-8 text-center text-xs text-slate-400">
            此區域暫無特別交通消息
            <div className="text-[11px] text-slate-500 mt-1">
              No active incidents for selected region
            </div>
          </div>
        )}

        {filteredItems.map((item) => {
          const badgeClass = REGION_BADGE[item.region] ?? REGION_BADGE.ALL;
          const regionLabel = REGION_LABEL[item.region] ?? item.region;
          return (
            <article
              key={item.id}
              className="p-3 rounded-lg bg-slate-950/70 border border-slate-800/90 hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${badgeClass}`}
                >
                  {regionLabel}
                </span>
                <span className="text-[10px] text-slate-400">{item.date}</span>
              </div>
              {item.title && (
                <h3 className="text-xs font-semibold text-white leading-snug mb-1">
                  {item.title}
                </h3>
              )}
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                {item.description}
              </p>
              {item.status && (
                <div className="mt-1.5 text-[10px] text-slate-500">狀態 Status: {item.status}</div>
              )}
            </article>
          );
        })}
      </div>
    </aside>
  );
};
