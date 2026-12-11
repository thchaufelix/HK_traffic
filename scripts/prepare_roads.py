#!/usr/bin/env python3
"""Build filtered WGS84 GeoJSON of IRN centreline segments used by irnAvgSpeed."""

from __future__ import annotations

import argparse
import json
import math
import os
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely.geometry import mapping

SPEED_XML_URL = "https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml"
CKAN_PACKAGE_URL = (
    "https://data.gov.hk/en-data/api/3/action/package_show?id=hk-td-tis_15-road-network-v2"
)
FGDB_ZIP_FALLBACK = "https://static.data.gov.hk/td/road-network-v2/RdNet_IRNP.gdb.zip"

USER_AGENT = "hk-traffic-map/1.0"
MISSING_NAMES = {"", "-99", "–９９", "None", "nan", "NaN", "null"}
MAX_BYTES = 5 * 1024 * 1024
SIMPLIFY_TOLERANCES = (0.00005, 0.0001, 0.00015, 0.0002, 0.0003, 0.0005)
COORD_DECIMALS = 6

REPO_ROOT = Path(__file__).resolve().parent.parent
OUTPUT_PATH = REPO_ROOT / "public" / "data" / "hk-traffic-roads.geojson"


def http_get(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "*/*"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def http_download(url: str, dest: Path, timeout: int = 300) -> None:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "*/*"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp, dest.open("wb") as fh:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            fh.write(chunk)


def extract_segment_ids(xml_bytes: bytes) -> set[str]:
    root = ET.fromstring(xml_bytes)
    ids: set[str] = set()
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag != "segment_id":
            continue
        raw = (el.text or "").strip()
        if not raw:
            continue
        ids.add(raw)
        try:
            ids.add(str(int(float(raw))))
        except ValueError:
            pass
    return ids


def ckan_fgdb_zip_url() -> str:
    try:
        payload = json.loads(http_get(CKAN_PACKAGE_URL).decode("utf-8"))
        resources = payload.get("result", {}).get("resources") or []
        ranked: list[str] = []
        for res in resources:
            url = str(res.get("url") or "").strip()
            if not url:
                continue
            blob = " ".join(
                [
                    url,
                    str(res.get("name") or ""),
                    str(res.get("description") or ""),
                    str(res.get("format") or ""),
                ]
            ).lower()
            is_zip = url.lower().endswith(".zip") or "zip" in str(res.get("format") or "").lower()
            if not is_zip:
                continue
            if "gdb" in blob or "rdnet" in blob or "irnp" in blob:
                ranked.insert(0, url)
            else:
                ranked.append(url)
        if ranked:
            return ranked[0]
    except Exception as exc:
        print(f"CKAN FGDB lookup failed, using fallback: {exc}")
    return FGDB_ZIP_FALLBACK


def find_gdb_dir(root: Path) -> Path:
    if root.is_dir() and root.name.lower().endswith(".gdb"):
        return root
    for dirpath, dirnames, _filenames in os.walk(root):
        current = Path(dirpath)
        if current.name.lower().endswith(".gdb"):
            return current
        for name in dirnames:
            if name.lower().endswith(".gdb"):
                return current / name
    raise FileNotFoundError(f"No .gdb directory found under {root}")


def load_centerline(gdb_path: Path) -> gpd.GeoDataFrame:
    layer_names: list[str] = []
    try:
        import pyogrio

        info = pyogrio.list_layers(str(gdb_path))
        layer_names = [str(row[0]) for row in info]
    except Exception:
        layer_names = []

    candidates = ["CENTERLINE", "CENTRELINE"]
    if layer_names:
        lower = {name.lower(): name for name in layer_names}
        matched = []
        for cand in candidates:
            actual = lower.get(cand.lower())
            if actual and actual not in matched:
                matched.append(actual)
        if matched:
            candidates = matched

    last_error: Exception | None = None
    for layer in candidates:
        try:
            return gpd.read_file(str(gdb_path), layer=layer, engine="pyogrio")
        except Exception as exc:
            last_error = exc
            continue
    raise RuntimeError(
        f"Could not read CENTERLINE/CENTRELINE from {gdb_path}. Layers={layer_names!r}"
    ) from last_error


def col_lookup(columns: list[str], *names: str) -> str | None:
    upper = {c.upper(): c for c in columns}
    for name in names:
        if name.upper() in upper:
            return upper[name.upper()]
    return None


def is_na(value: object) -> bool:
    if value is None:
        return True
    try:
        result = pd.isna(value)
        if isinstance(result, bool):
            return result
    except Exception:
        pass
    if isinstance(value, float) and math.isnan(value):
        return True
    return False


def clean_name(value: object) -> str:
    if is_na(value):
        return ""
    text = str(value).strip()
    if text in MISSING_NAMES:
        return ""
    return text


def parse_route_id(value: object) -> int | None:
    if is_na(value):
        return None
    text = str(value).strip()
    if not text or text in MISSING_NAMES:
        return None
    try:
        return int(float(text))
    except (TypeError, ValueError):
        return None


def round_coords(obj: object, ndigits: int = COORD_DECIMALS) -> object:
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(c), ndigits) for c in obj]
        return [round_coords(item, ndigits) for item in obj]
    return obj


def geometry_to_json(geom: object) -> dict | None:
    if geom is None:
        return None
    try:
        if geom.is_empty:
            return None
    except Exception:
        return None
    geo = mapping(geom)
    coords = round_coords(geo.get("coordinates"))
    if not coords:
        return None
    geo["coordinates"] = coords
    return geo


def build_feature_collection(gdf: gpd.GeoDataFrame, tolerance: float) -> dict:
    simplified = gdf.copy()
    simplified["geometry"] = simplified.geometry.simplify(tolerance, preserve_topology=True)
    features: list[dict] = []
    for _, row in simplified.iterrows():
        route_id = parse_route_id(row.get("_route_id"))
        if route_id is None:
            continue
        geom = geometry_to_json(row.geometry)
        if geom is None:
            continue
        features.append(
            {
                "type": "Feature",
                "id": route_id,
                "properties": {
                    "ROUTE_ID": str(int(route_id)),
                    "ROAD_NAME_TC": clean_name(row.get("_name_tc")),
                    "ROAD_NAME_EN": clean_name(row.get("_name_en")),
                },
                "geometry": geom,
            }
        )
    return {"type": "FeatureCollection", "features": features}


def wgs84_bounds(gdf: gpd.GeoDataFrame) -> list[float]:
    if gdf.empty:
        return [0.0, 0.0, 0.0, 0.0]
    minx, miny, maxx, maxy = gdf.total_bounds
    return [
        round(float(minx), COORD_DECIMALS),
        round(float(miny), COORD_DECIMALS),
        round(float(maxx), COORD_DECIMALS),
        round(float(maxy), COORD_DECIMALS),
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare HK IRN traffic road GeoJSON")
    parser.add_argument(
        "--gdb-zip",
        default=None,
        help="Path to a local cached RdNet_IRNP.gdb.zip (skip download)",
    )
    args = parser.parse_args()

    print(f"Fetching speed XML: {SPEED_XML_URL}")
    segment_ids = extract_segment_ids(http_get(SPEED_XML_URL))
    print(f"Unique segment_id values: {len(segment_ids)}")

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="irn-gdb-") as tmp:
        tmp_path = Path(tmp)
        if args.gdb_zip:
            zip_path = Path(args.gdb_zip)
            if not zip_path.is_file():
                raise FileNotFoundError(f"--gdb-zip not found: {zip_path}")
        else:
            fgdb_url = ckan_fgdb_zip_url()
            print(f"Downloading FGDB ZIP: {fgdb_url}")
            zip_path = tmp_path / "RdNet_IRNP.gdb.zip"
            http_download(fgdb_url, zip_path)

        extract_dir = tmp_path / "extracted"
        extract_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(extract_dir)

        gdb_path = find_gdb_dir(extract_dir)
        print(f"Reading centreline from {gdb_path}")
        gdf = load_centerline(gdb_path)

        route_col = col_lookup(list(gdf.columns), "ROUTE_ID")
        tc_col = col_lookup(list(gdf.columns), "STREET_CNAME")
        en_col = col_lookup(list(gdf.columns), "STREET_ENAME")
        if route_col is None:
            raise RuntimeError(f"ROUTE_ID column missing. Columns={list(gdf.columns)!r}")

        gdf["_route_id"] = gdf[route_col]
        gdf["_name_tc"] = gdf[tc_col] if tc_col else ""
        gdf["_name_en"] = gdf[en_col] if en_col else ""
        gdf["_route_id_str"] = gdf["_route_id"].map(
            lambda v: str(int(parse_route_id(v))) if parse_route_id(v) is not None else ""
        )
        gdf = gdf[gdf["_route_id_str"].isin(segment_ids)].copy()
        print(f"Filtered centreline rows: {len(gdf)}")

        if gdf.crs is None:
            gdf = gdf.set_crs(epsg=2326)
        gdf = gdf.to_crs(epsg=4326)
        gdf = gdf[~gdf.geometry.isna() & ~gdf.geometry.is_empty].copy()

        last_collection: dict | None = None
        last_size = 0
        for tolerance in SIMPLIFY_TOLERANCES:
            collection = build_feature_collection(gdf, tolerance)
            with OUTPUT_PATH.open("w", encoding="utf-8", newline="\n") as fh:
                json.dump(collection, fh, ensure_ascii=False, separators=(",", ":"))
            last_collection = collection
            last_size = OUTPUT_PATH.stat().st_size
            print(
                f"tolerance={tolerance}: {len(collection['features'])} features, "
                f"{last_size / (1024 * 1024):.3f} MB"
            )
            if last_size < MAX_BYTES:
                break

        feature_count = len(last_collection["features"]) if last_collection else 0
        size_mb = last_size / (1024 * 1024)
        bounds = wgs84_bounds(gdf)
        print(f"feature count: {feature_count}")
        print(f"file size MB: {size_mb:.3f}")
        print(f"WGS84 bounds: {bounds}")
        print(f"wrote {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
