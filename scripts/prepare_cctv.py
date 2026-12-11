#!/usr/bin/env python3
"""Build static CCTV camera JSON from Transport Department location XMLs."""

from __future__ import annotations

import json
import math
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

CKAN_PACKAGE_URL = (
    "https://data.gov.hk/en-data/api/3/action/package_show?id=hk-td-tis_2-traffic-snapshot-images"
)
EN_XML_NAME = "Traffic_Camera_Locations_En.xml"
TC_XML_NAME = "Traffic_Camera_Locations_Tc.xml"
EN_XML_FALLBACK = (
    "https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml"
)
TC_XML_FALLBACK = (
    "https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_Tc.xml"
)

USER_AGENT = "hk-traffic-map/1.0"
LAT_MIN, LAT_MAX = 22.0, 22.7
LON_MIN, LON_MAX = 113.7, 114.6

REGION_MAP = {
    "Hong Kong Island": "HKI",
    "香港島": "HKI",
    "Kowloon": "KLN",
    "九龍": "KLN",
    "New Territories": "NT",
    "新界": "NT",
}

REPO_ROOT = Path(__file__).resolve().parent.parent
OUTPUT_PATH = REPO_ROOT / "public" / "data" / "cctv-cameras.json"


def http_get(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/xml, text/xml, */*"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def ckan_resource_url(filename: str, fallback: str) -> str:
    try:
        payload = json.loads(http_get(CKAN_PACKAGE_URL).decode("utf-8"))
        resources = payload.get("result", {}).get("resources") or []
        needle = filename.lower()
        for res in resources:
            url = str(res.get("url") or "").strip()
            name = str(res.get("name") or "")
            if needle in url.lower() or needle in name.lower():
                return url
    except Exception as exc:
        print(f"CKAN lookup failed for {filename}, using fallback: {exc}")
    return fallback


def local_tag(el: ET.Element) -> str:
    return el.tag.split("}")[-1]


def child_text(parent: ET.Element, name: str) -> str:
    target = name.lower()
    for child in parent:
        if local_tag(child).lower() == target:
            return (child.text or "").strip()
    return ""


def parse_images(xml_bytes: bytes) -> list[dict[str, str]]:
    root = ET.fromstring(xml_bytes)
    items: list[dict[str, str]] = []
    for el in root.iter():
        if local_tag(el).lower() != "image":
            continue
        items.append(
            {
                "key": child_text(el, "key"),
                "region": child_text(el, "region"),
                "description": child_text(el, "description"),
                "latitude": child_text(el, "latitude"),
                "longitude": child_text(el, "longitude"),
            }
        )
    return items


def map_region(*values: str) -> str:
    for raw in values:
        text = (raw or "").strip()
        if not text:
            continue
        if text in REGION_MAP:
            return REGION_MAP[text]
        return text
    return ""


def parse_coord(value: str) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(number):
        return None
    return number


def valid_hk_coords(lat: float, lon: float) -> bool:
    return LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX


def merge_cameras(en_items: list[dict[str, str]], tc_items: list[dict[str, str]]) -> list[dict]:
    merged: dict[str, dict] = {}

    def ingest(item: dict[str, str], lang: str) -> None:
        key = (item.get("key") or "").strip()
        if not key:
            return
        rec = merged.setdefault(
            key,
            {
                "key": key,
                "region": "",
                "descriptionTc": "",
                "descriptionEn": "",
                "lat": None,
                "lon": None,
            },
        )
        region = map_region(item.get("region") or "", rec.get("region") or "")
        if region:
            rec["region"] = region
        desc = (item.get("description") or "").strip()
        if lang == "en":
            rec["descriptionEn"] = desc
        else:
            rec["descriptionTc"] = desc
        lat = parse_coord(item.get("latitude") or "")
        lon = parse_coord(item.get("longitude") or "")
        if lat is not None and lon is not None and valid_hk_coords(lat, lon):
            rec["lat"] = lat
            rec["lon"] = lon

    for item in en_items:
        ingest(item, "en")
    for item in tc_items:
        ingest(item, "tc")

    cameras: list[dict] = []
    for rec in merged.values():
        lat = rec.get("lat")
        lon = rec.get("lon")
        if not isinstance(lat, float) or not isinstance(lon, float):
            continue
        if not valid_hk_coords(lat, lon):
            continue
        cameras.append(
            {
                "key": rec["key"],
                "region": rec.get("region") or "",
                "descriptionTc": rec.get("descriptionTc") or "",
                "descriptionEn": rec.get("descriptionEn") or "",
                "lat": lat,
                "lon": lon,
            }
        )
    cameras.sort(key=lambda c: c["key"])
    return cameras


def main() -> None:
    en_url = ckan_resource_url(EN_XML_NAME, EN_XML_FALLBACK)
    tc_url = ckan_resource_url(TC_XML_NAME, TC_XML_FALLBACK)
    print(f"Fetching EN CCTV XML: {en_url}")
    print(f"Fetching TC CCTV XML: {tc_url}")
    en_items = parse_images(http_get(en_url))
    tc_items = parse_images(http_get(tc_url))
    cameras = merge_cameras(en_items, tc_items)

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT_PATH.open("w", encoding="utf-8", newline="\n") as fh:
        json.dump(cameras, fh, ensure_ascii=False, indent=2)
    print(f"camera count: {len(cameras)}")
    print(f"wrote {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
