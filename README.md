# 香港實時交通地圖 | HK Live Traffic Map

A 100% free, open-source real-time Hong Kong traffic dashboard built with **Vite + React + TypeScript + Tailwind CSS + Leaflet**, powered by **Hong Kong Government Open Data (DATA.GOV.HK)** and **Cloudflare Pages Functions** (\$0/month hosting, no API keys required).

---

## Core Features

1. **Live Traffic Speed Layer (即時行車速度圖層)**
   - Renders **4,512** major Hong Kong road segments from Transport Department's Intelligent Road Network (IRN 2nd Gen) on an accelerated Leaflet Canvas renderer.
   - Polls `irnAvgSpeed-all.xml` every **120 seconds** (with countdown timer and manual refresh) and color-codes roads:
     - **Green (`#22c55e`)**: ≥ 40 km/h (暢順 Smooth)
     - **Yellow (`#eab308`)**: 20–39 km/h (緩慢 Moderate)
     - **Red (`#ef4444`)**: < 20 km/h (擠塞 Congested)
     - **Gray (`#94a3b8`)**: No valid data (無數據)
   - Hover or tap any road segment for road name (Traditional Chinese & English), `ROUTE_ID`, and live speed.

2. **Live Traffic CCTV Snapshots & Bidirectional Grouping (交通快拍與來回線雙鏡頭)**
   - Displays **1,013** Transport Department traffic snapshot cameras with `Supercluster` spatial clustering.
   - Automatically detects and pairs nearby opposite-direction cameras (`東行 ↔ 西行` / `北行 ↔ 南行`) into **146 bidirectional (`⇄` / `⇅`) stations**—clicking a violet bidirectional marker opens a side-by-side dual-feed popup with a shared manual refresh button.

3. **Special Traffic News (特別交通消息)**
   - Live incident feed from Transport Department (`trafficnews.xml`) with automatic region classification and filtering: **全部 All** / **港島 HKI** / **九龍 KLN** / **新界 NT**.

4. **Free, Watermark-Free Basemaps (免費底圖切換)**
   - **地政總署 LandsD (Default)**: Official Hong Kong Lands Department CSDI XYZ topographic basemap + Traditional Chinese label overlay (`mapapi.hkmapservice.gov.hk`), with automatic fallback if unreachable.
   - **淺色 Light / 深色 Dark**: OpenStreetMap tiles (`tile.openstreetmap.org`) with CSS dark-mode filtering for night viewing.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Vite 6, React 19, TypeScript, Tailwind CSS, `lucide-react` |
| **Map & Clustering** | `leaflet` (`preferCanvas: true`), `supercluster` |
| **Backend Proxy** | Cloudflare Workers / Pages Functions (`/worker/index.ts`, `/functions/api/*`) |
| **Static Data** | Pre-processed WGS84 GeoJSON & CCTV JSON in `public/data/` |
| **Hosting** | GitHub + Cloudflare Workers (Static Assets) or Cloudflare Pages |

---

## Repository Structure

```text
HK_traffic/
├── functions/
│   └── api/
│       ├── _xml.ts                    # Zero-dependency Edge XML parser & PagesFunction types
│       ├── traffic-speed.ts           # GET /api/traffic-speed (irnAvgSpeed-all.xml -> JSON)
│       └── traffic-news.ts            # GET /api/traffic-news (trafficnews.xml -> JSON)
├── worker/
│   └── index.ts                       # Cloudflare Workers entry routing /api/* & static ASSETS
├── public/
│   └── data/
│       ├── hk-traffic-roads.geojson   # Pre-processed IRN road segments (~1.08 MB, WGS84)
│       └── cctv-cameras.json          # 1,013 Transport Dept CCTV cameras (WGS84)
├── scripts/
│   ├── prepare_roads.py               # Convert IRN 2nd Gen FGDB -> filtered WGS84 GeoJSON
│   └── prepare_cctv.py                # Convert TD CCTV XML -> cctv-cameras.json
├── src/
│   ├── components/
│   │   ├── TrafficMap.tsx             # Leaflet map, Canvas speed layer, Supercluster CCTV & popups
│   │   ├── LayerControls.tsx          # Layer toggles, basemap switcher, speed legend, refresh timer
│   │   └── TrafficNewsPanel.tsx       # Collapsible special traffic news panel with region filter
│   ├── services/
│   │   └── api.ts                     # Fetch wrappers for /data/* and /api/*
│   ├── types/
│   │   └── traffic.ts                 # TypeScript interfaces
│   ├── utils/
│   │   └── cctvGrouping.ts            # Bidirectional opposite-direction CCTV pairing logic
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── doc/                               # Planning and API reference notes
├── package.json
├── vite.config.ts                     # Includes local dev middleware mapping /api/* -> functions/api/*
└── wrangler.jsonc                     # Cloudflare Workers Static Assets & /api/* routing config
```

---

## Backend Proxy API (`functions/api/`)

| Endpoint | Upstream Source | Cache-Control | Response Shape |
| :--- | :--- | :--- | :--- |
| `GET /api/traffic-speed` | `https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml` | `public, max-age=60, s-maxage=90` | `{ updatedAt, segments: Record<id, { speed, valid }> }` |
| `GET /api/traffic-news` | `https://www.td.gov.hk/tc/special_news/trafficnews.xml` | `public, max-age=60, s-maxage=60` | `{ updatedAt, items: Array<{ id, title, description, region, date, status }> }` |

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. In local development, `vite.config.ts` includes a built-in `cloudflarePagesApiDevPlugin` middleware that routes `/api/traffic-speed` and `/api/traffic-news` directly to `functions/api/*.ts`.

To type-check and create a production build:

```bash
npm run build
```

---

## Updating Static Map Data (Optional)

Static road geometry and CCTV camera lists are already committed under `public/data/`. To refresh them from `data.gov.hk`:

```bash
pip install geopandas pyogrio shapely requests
python scripts/prepare_roads.py
python scripts/prepare_cctv.py
```

---

## Deploying to Cloudflare

### Option A: Cloudflare Workers (with Static Assets — configured via `wrangler.jsonc`)

1. Push this repository to GitHub.
2. In Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Workers** -> **Import a repository**.
3. Set Build command to `npm run build` and Deploy command to `npx wrangler deploy`.
4. `wrangler.jsonc` automatically serves `dist/` as Static Assets (`not_found_handling: "single-page-application"`) and routes `/api/*` first through `worker/index.ts`.

### Option B: Cloudflare Pages

1. Push this repository to GitHub.
2. In Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Configure build settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Deploy. Cloudflare Pages automatically serves `dist/` and deploys `functions/api/*` as Pages Functions.

---

## Data Sources & Attribution

- **Traffic Speed, CCTV Snapshots & Special Traffic News:** Transport Department, HKSAR Government via [DATA.GOV.HK](https://data.gov.hk)
- **Hong Kong Basemap & Labels:** Lands Department, HKSAR Government CSDI Map API (`mapapi.hkmapservice.gov.hk`)
- **Fallback / Light & Dark Basemaps:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
