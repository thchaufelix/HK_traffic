# Hong Kong Live Traffic Map — Implementation Plan (Plan B: 100% Free Open-Source)

## 1. Project Overview

Build a real-time Hong Kong traffic dashboard and interactive map using **100% free open-source mapping tools** and **Hong Kong Government Open Data (DATA.GOV.HK)**, hosted at **\$0/month** on **Cloudflare Pages** (connected to GitHub).

### Core Features

1. **Live Traffic Speed Layer:** Color-coded major roads and highways (Green / Yellow / Red) updated every 2 minutes using Transport Department detector data (`irnAvgSpeed-all.xml`) joined with pre-processed IRN 2nd Gen road geometry.
2. **Live Traffic CCTV Snapshots:** Interactive clustered markers showing real-time camera feeds across Hong Kong.
3. **Special Traffic News:** Real-time incident feed (accidents, road closures, bad weather) with region filtering.
4. **TDAS Route & 3-Tunnel Predictor:** Point-to-point ETA prediction (departing now up to +90 mins) and Cross-Harbour Tunnel (CHT / EHT / WHT) comparison using the TDAS API.

---

## 2. Tech Stack & Architecture

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | Vite + React + TypeScript + Tailwind CSS | Fast, lightweight SPA |
| **Map Engine** | `maplibre-gl` | GPU-accelerated vector/GeoJSON rendering (free, no API key) |
| **Basemap** | HK Lands Department Basemap API (`mapapi.hkmapservice.gov.hk`) or CartoDB Dark/Positron | Free basemap tiles (LandsD provides accurate Traditional Chinese HK place names) |
| **Backend Proxy** | Cloudflare Pages Functions (`/functions/api/*`) | Solves CORS, converts TD XML to JSON, caches responses for 60–120s |
| **Static Data** | `/public/data/` (GeoJSON & CCTV JSON, < 5MB total) | Pre-processed road network geometry & camera locations |
| **Hosting & CI/CD** | GitHub + Cloudflare Pages | Auto-deploy on `git push`, \$0/month |

---

## 3. Repository Structure

```text
hk-traffic-map/
├── functions/                     # Cloudflare Pages Functions (Backend Proxy)
│   └── api/
│       ├── traffic-speed.ts       # GET: Proxy & parse irnAvgSpeed-all.xml -> JSON
│       ├── traffic-news.ts        # GET: Proxy & parse trafficnews.xml -> JSON
│       └── tdas-route.ts          # POST: Proxy to TDAS Route API
├── public/
│   └── data/
│       ├── hk-traffic-roads.geojson   # Pre-processed IRN roads (WGS84, simplified)
│       └── cctv-cameras.json          # Static list of TD CCTV cameras (WGS84)
├── scripts/                       # One-time local data preprocessing scripts
│   ├── prepare_roads.py           # Convert IRN FGDB -> filtered WGS84 GeoJSON
│   └── prepare_cctv.py            # Convert TD CCTV CSV/XML -> static JSON
├── src/
│   ├── components/
│   │   ├── TrafficMap.tsx         # MapLibre GL map, road layer, CCTV clusters
│   │   ├── LayerControls.tsx      # Toggle layers, basemap theme, refresh timer
│   │   ├── TrafficNewsPanel.tsx   # Live special traffic news sidebar/drawer
│   │   └── TdasRoutePanel.tsx     # Origin/Dest picker, departIn slider, 3-tunnel cards
│   ├── services/
│   │   └── api.ts                 # Frontend fetch wrappers for /api/*
│   ├── types/
│   │   └── traffic.ts             # TypeScript interfaces
│   ├── App.tsx
│   └── main.tsx
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 4. Data Sources & One-Time Preprocessing (`scripts/`)

### 4.1 Road Network Geometry (`scripts/prepare_roads.py`)

* **Raw Sources:**
  * Road Network (2nd Generation) FGDB ZIP from `data.gov.hk` (`hk-td-tis_15-road-network-v2`)
  * Live speed XML: `https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml`
* **Processing Steps (Python `geopandas` / `pyogrio`):**
  1. Fetch `irnAvgSpeed-all.xml` and extract all unique `segment_id` / `route_id` values.
  2. Read the `CENTRELINE` layer from the IRN FGDB.
  3. Filter rows to keep **only** road segments present in the speed XML (dramatically reduces file size from >100MB to \~2–5MB).
  4. Reproject CRS from **HK80 (`EPSG:2326`)** to **WGS84 (`EPSG:4326`)**.
  5. Simplify geometries (`tolerance=0.00005`) and keep only essential properties (`ROUTE_ID`, `ROAD_NAME_TC`, `ROAD_NAME_EN`).
  6. Export to `public/data/hk-traffic-roads.geojson`.

### 4.2 CCTV Camera Locations (`scripts/prepare_cctv.py`)

* **Raw Source:** Traffic Snapshot Images CSV/XML from `data.gov.hk` (`hk-td-tis_2-traffic-snapshot-images`)
* **Processing Steps:**
  1. Parse camera `key`, `region`, `description` (TC/EN), and coordinates (`latitude`, `longitude` in WGS84).
  2. Export to `public/data/cctv-cameras.json`.
  3. Live image URL pattern (loaded directly in frontend `<img>`): `https://tdcctv.data.one.gov.hk/${key}.JPG?t=${timestamp}`

---

## 5. Backend Proxy API Specification (`functions/api/`)

All endpoints run as Cloudflare Pages Functions (edge runtime, no Node-only packages). Use `fast-xml-parser` or lightweight regex/XML parsing compatible with Cloudflare Workers.

### 5.1 `GET /api/traffic-speed`

* **Upstream:** `https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml`
* **Cache-Control:** `public, max-age=60, s-maxage=90`
* **Output JSON:**

  ```json
  {
    "updatedAt": "2026-12-11T10:15:00+08:00",
    "segments": {
      "3086": { "speed": 48, "valid": true },
      "5461": { "speed": 15, "valid": true }
    }
  }
  ```

### 5.2 `GET /api/traffic-news`

* **Upstream:** `https://www.td.gov.hk/tc/special_news/trafficnews.xml`
* **Cache-Control:** `public, max-age=60, s-maxage=60`
* **Output JSON:** Array of `{ id, title, description, region, date, status }`.

### 5.3 `POST /api/tdas-route`

* **Upstream:** `POST https://tdas-api.hkemobility.gov.hk/tdas/api/route`
* **Behavior:**
  * Forward JSON body (`start`, `end`, `departIn`, `lang`, `type`, `tunnel`).
  * Ensure longitude key is `long` and default `buffer` to `100` if omitted.
  * **Auto-retry:** If upstream returns `400` with `"No road centreline is found"`, automatically retry once with `buffer: 300`.
  * Reference `tdas-traffic-route-api.md` for full schema.

---

## 6. Phased Implementation Roadmap

### Phase 1: Project Setup & Data Preprocessing

* \[ \] Initialize Vite + React + TypeScript + Tailwind CSS project.
* \[ \] Install `maplibre-gl` and `lucide-react`.
* \[ \] Write and run `scripts/prepare_roads.py` and `scripts/prepare_cctv.py` to generate static data in `public/data/`.
* \[ \] Verify `hk-traffic-roads.geojson` size is under 5MB and renders cleanly in WGS84.

### Phase 2: Base Map & Live Traffic Speed Layer (MVP)

* \[ \] Build `TrafficMap.tsx` centered on Hong Kong (`[114.1694, 22.3193]`, zoom `11`).
* \[ \] Configure basemap (HK LandsD tile layer or CartoDB Positron/Dark Matter toggle).
* \[ \] Implement `functions/api/traffic-speed.ts`.
* \[ \] Load `hk-traffic-roads.geojson` as a MapLibre GeoJSON source and dynamically style line colors using `setFeatureState` or property join:
  * **Green (`#22c55e`):** Speed >= 40 km/h (Smooth)
  * **Yellow (`#eab308`):** 20 <= Speed < 40 km/h (Moderate)
  * **Red (`#ef4444`):** Speed < 20 km/h (Congested)
  * **Gray (`#94a3b8`):** No valid data
* \[ \] Add auto-refresh polling every 120 seconds with a manual refresh button and last-updated timestamp.

### Phase 3: CCTV Cameras & Special Traffic News

* \[ \] Load `cctv-cameras.json` into MapLibre with **clustering enabled** (`cluster: true`, `clusterMaxZoom: 14`).
* \[ \] Clicking an individual CCTV marker opens a MapLibre Popup displaying the live snapshot image (`?t=Date.now()`) with a manual "Refresh Image" button and fallback error state.
* \[ \] Implement `functions/api/traffic-news.ts` and `TrafficNewsPanel.tsx` (collapsible drawer/sidebar with region filter: All / HK Island / Kowloon / New Territories).

### Phase 4: TDAS Route & 3-Tunnel Predictor

* \[ \] Implement `functions/api/tdas-route.ts`.
* \[ \] Build `TdasRoutePanel.tsx`:
  * Allow clicking on the map to set Origin & Destination markers, plus quick presets (e.g. Tuen Mun -> Central, Sha Tin -> TST).
  * Add `departIn` selector (`0`, `15`, `30`, `45`, `60`, `75`, `90` mins).
  * Display ETA, distance, average speed, and **Cross-Harbour Tunnel comparison cards** (`cht`, `eht`, `wht`) from the `ar` response array.

---

## 7. Deployment Checklist (GitHub + Cloudflare Pages)

1. Push repository to GitHub.
2. In Cloudflare Dashboard -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Select the GitHub repository and configure build settings:
   * **Framework preset:** `Vite`
   * **Build command:** `npm run build`
   * **Build output directory:** `dist`
4. Deploy! Cloudflare automatically detects and deploys `/functions/api/*` alongside the static frontend.