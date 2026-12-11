# Hong Kong Transport Department — TDAS Traffic Route API Specification

This document provides the complete technical specification for integrating the **Traffic Data Analytics System (TDAS) Driving Route API** from DATA.GOV.HK (Transport Department).

* **Dataset:** Traffic data from Traffic Data Analytics System (`hk-td-tis_28-traffic-data-tdas`)
* **Official Spec PDF:** `https://tdas-api.hkemobility.gov.hk/tdas/specification/TD_TDAS_API_Specifications.pdf`
* **Data Update Frequency:** Every 5 minutes
* **Authentication:** None required (Public API)
* **Underlying Road Network:** Transport Department Intelligent Road Network (IRN) 2nd Generation (`https://data.gov.hk/en-data/dataset/hk-td-tis_15-road-network-v2`)

---

## 1. Endpoint & Headers

| Property | Value |
| :--- | :--- |
| **Method** | `POST` |
| **URL** | `https://tdas-api.hkemobility.gov.hk/tdas/api/route` |
| **Headers** | `Content-Type: application/json` |

---

## 2. Request Body Specification

Send a JSON payload with the following parameters:

| Field | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `start` | `Object` | **Yes** | — | Starting location coordinates + optional search buffer. |
| `end` | `Object` | **Yes** | — | Destination location coordinates + optional search buffer. |
| `departIn` | `number` | No | `0` | Minutes from current time to depart. Allowed values: `0`, `15`, `30`, `45`, `60`, `75`, `90`. (If another value is passed, the closest valid option is applied). |
| `lang` | `string` | No | `"tc"` | Response language: `"tc"` (Traditional Chinese), `"sc"` (Simplified Chinese), `"en"` (English). |
| `type` | `string` | No | `"ST"` | Routing preference: `"ST"` (Shortest Time) or `"SD"` (Shortest Distance). |
| `tunnel` | `string` | No | — | Force a specific cross-harbour tunnel when crossing between HK Island and Kowloon: `"cht"` (Cross-Harbour Tunnel), `"eht"` (Eastern Harbour Crossing), or `"wht"` (Western Harbour Crossing). |

### Coordinate Object (`start` / `end`)

Supports **either** WGS84 (`lat`, `long`) **or** HK80 (`x`, `y`):

> **⚠️ Important:** The longitude key is **`long`** (NOT `lng` or `lon`).

```json
// Option 1: WGS84 (Decimal degrees)
{
  "lat": 22.287826,
  "long": 114.204979,
  "buffer": 50
}

// Option 2: HK80 Grid
{
  "x": 834869.80,
  "y": 818075.18,
  "buffer": 50
}
```

* `buffer` (`number`, optional): Maximum radius in **meters** to snap the coordinate to the closest road centreline. Defaults to `50` meters if omitted. Increase this (e.g. `100`–`300`) if coordinates might be slightly off-road (e.g. inside a building or park).

### Sample Request

```json
{
  "start": {
    "lat": 22.287826,
    "long": 114.204979
  },
  "end": {
    "lat": 22.342032,
    "long": 114.154581
  },
  "departIn": 15,
  "lang": "en",
  "type": "ST",
  "tunnel": "wht"
}
```

---

## 3. Response Specification (`200 OK`)

### Top-Level Fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `jSpeed` | `string` | Overall average journey speed (e.g. `"50 km/h"`). |
| `distM` | `number` | Total route distance in meters (e.g. `15605`). |
| `distU` | `string` | Formatted total distance with unit (e.g. `"15.6 km"`). |
| `eta` | `string` | Estimated total journey time in `hh:mm` format (e.g. `"00:20"`). |
| `cht` | `boolean` | `true` if Cross-Harbour Tunnel is used. |
| `wht` | `boolean` | `true` if Western Harbour Crossing is used. |
| `eht` | `boolean` | `true` if Eastern Harbour Crossing is used. |
| `ar` | `Array<AltRoute>` | Alternate cross-harbour routes (present if crossing the harbour). Each item contains `name` (`"cht"` \| `"wht"` \| `"eht"`), `distU`, and `eta`. |
| `route` | `Array<RoutePart>` | Detailed route segments and IRN road centreline IDs. |

### `route` & `segment` Structure

* `route[].start` / `route[].end`:
  * `intersect`: `[number, number]` — Coordinate pair `[lat, long]` (or `[x, y]`).
  * `rid`: `number` — `Route_ID` of the Centreline feature in the IRN dataset.
* `route[].segment[]`:
  * `dir`: `number` — Travel direction code:
    * `0`: turn to
    * `1`: keep / turn left to
    * `2`: keep / turn right to
    * `3`: keep going to
    * `4`: turn around to
  * `rid`: `number[]` — Array of `Route_ID`s of Centreline features in IRN.
  * `ped` *(optional)*: `Array<{ id: number, desc: string }>` — Pedestrian Zone info (`PED_ZONE_ID` and description), if applicable.

### Sample Response

```json
{
  "jSpeed": "50 km/h",
  "distM": 15605,
  "distU": "15.6 km",
  "eta": "00:20",
  "cht": false,
  "eht": false,
  "wht": true,
  "ar": [
    {
      "name": "cht",
      "distU": "17.97 km",
      "eta": "00:32"
    },
    {
      "name": "eht",
      "distU": "22.16 km",
      "eta": "00:29"
    }
  ],
  "route": [
    {
      "start": {
        "rid": 3086,
        "intersect": [22.287826, 114.204979]
      },
      "end": {
        "rid": 268304,
        "intersect": [22.342032, 114.154581]
      },
      "segment": [
        { "dir": 3, "rid": [3086] },
        { "dir": 1, "rid": [5461] },
        { "dir": 1, "rid": [2222, 1728] }
      ]
    }
  ]
}
```

---

## 4. Error Handling

| HTTP Status | Example Response Body | Cause & Recommended Fix |
| :---: | :--- | :--- |
| **400** | `{"Message": "No route is available. Please review the location(s) of origin and/or destination."}` | Unroutable coordinates (e.g. restricted area, island without road link). |
| **400** | `{"Message": "No road centreline is found within 50m from the [start/end] location."}` | Coordinate is too far from a road. Retry with a larger `buffer` (e.g. `150` or `300`). |
| **500** | *(Internal Server Error)* | Upstream TDAS server error. Implement retry with backoff. |

---

## 5. Code Examples

### cURL

```bash
curl -X POST "https://tdas-api.hkemobility.gov.hk/tdas/api/route" \
  -H "Content-Type: application/json" \
  -d '{
    "start": { "lat": 22.287826, "long": 114.204979, "buffer": 100 },
    "end": { "lat": 22.342032, "long": 114.154581, "buffer": 100 },
    "departIn": 0,
    "lang": "en",
    "type": "ST"
  }'
```

### TypeScript (Fetch + Interfaces)

```typescript
export type Wgs84Coord = { lat: number; long: number; buffer?: number };
export type Hk80Coord = { x: number; y: number; buffer?: number };

export interface TdasRouteRequest {
  start: Wgs84Coord | Hk80Coord;
  end: Wgs84Coord | Hk80Coord;
  departIn?: 0 | 15 | 30 | 45 | 60 | 75 | 90;
  lang?: "tc" | "sc" | "en";
  type?: "ST" | "SD";
  tunnel?: "cht" | "eht" | "wht";
}

export interface TdasRouteResponse {
  jSpeed: string;
  distM: number;
  distU: string;
  eta: string; // "hh:mm"
  cht: boolean;
  wht: boolean;
  eht: boolean;
  ar?: Array<{
    name: "cht" | "wht" | "eht";
    distU: string;
    eta: string;
  }>;
  route: Array<{
    start: { rid: number; intersect: [number, number] };
    end: { rid: number; intersect: [number, number] };
    segment: Array<{
      dir: 0 | 1 | 2 | 3 | 4;
      rid: number[];
      ped?: Array<{ id: number; desc: string }>;
    }>;
  }>;
}

export async function fetchTdasRoute(
  payload: TdasRouteRequest
): Promise<TdasRouteResponse> {
  const res = await fetch("https://tdas-api.hkemobility.gov.hk/tdas/api/route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`TDAS API Error (${res.status}): ${errBody}`);
  }

  return res.json();
}
```

### Python (`requests`)

```python
import requests

URL = "https://tdas-api.hkemobility.gov.hk/tdas/api/route"

payload = {
    "start": {"lat": 22.287826, "long": 114.204979, "buffer": 100},
    "end": {"lat": 22.342032, "long": 114.154581, "buffer": 100},
    "departIn": 15,
    "lang": "en",
    "type": "ST",
}

response = requests.post(URL, json=payload, timeout=15)
response.raise_for_status()
data = response.json()

print(f"ETA: {data['eta']}, Distance: {data['distU']}, Avg Speed: {data['jSpeed']}")
```

---

## 6. Integration Notes for AI Agent / Developer

1. **Key Naming:** Always use `"long"` (not `"lng"`) for WGS84 longitude.
2. **Buffer Fallback:** Default `buffer` is `50`m, which frequently triggers `400 Bad Request` if coordinates come from geocoders or map clicks inside buildings. Recommend defaulting `buffer` to `100`–`200`m or retrying with a larger buffer on `400`.
3. **No Polyline Geometry Returned:** This API returns IRN `rid` (Route IDs) rather than GeoJSON polylines. If you only need **ETA, distance, average speed, and tunnel comparison**, parse `eta`, `distM`, `distU`, `jSpeed`, and `ar` directly. If you need to draw the route on a map, you must join `rid` against the Transport Department's **Road Network (2nd Generation)** dataset.
4. **CORS:** If calling from a browser frontend, proxy the request through your backend to avoid potential CORS restrictions.