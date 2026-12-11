import {
  extractTags,
  extractTagText,
  handleCorsOptions,
  jsonResponse,
  withEdgeCache,
  type PagesFunction,
} from "./_xml";

const UPSTREAM = "https://www.td.gov.hk/tc/special_news/trafficnews.xml";

type RegionCode = "HKI" | "KLN" | "NT" | "ALL";

const TERRITORY_WIDE = [
  "全港",
  "全香港",
  "各區",
  "多區",
  "廣泛地區",
  "多處地方",
  "territory-wide",
  "hong kong-wide",
  "hong kong wide",
  "all districts",
  "multiple districts",
  "various districts",
];

const CROSS_REGION_PHRASES = [
  "紅磡海底隧道",
  "東區海底隧道",
  "西區海底隧道",
  "海底隧道",
  "紅隧",
  "東隧",
  "西隧",
  "過海",
  "過海隧道",
  "獅子山隧道",
  "大老山隧道",
  "將軍澳隧道",
  "尖山及沙田嶺隧道",
  "尖山隧道",
  "沙田嶺隧道",
  "cross-harbour tunnel",
  "cross harbour tunnel",
  "eastern harbour crossing",
  "western harbour crossing",
  "lion rock tunnel",
  "tate's cairn tunnel",
  "tates cairn tunnel",
  "tseung kwan o tunnel",
  "eagle's nest tunnel",
  "eagles nest tunnel",
  "sha tin heights tunnel",
];

const HKI_KEYWORDS = [
  "香港島",
  "港島",
  "中西區",
  "灣仔區",
  "灣仔",
  "東區走廊",
  "東區",
  "南區",
  "中環",
  "金鐘",
  "上環",
  "西環",
  "西營盤",
  "堅尼地城",
  "石塘咀",
  "石塘嘴",
  "摩星嶺",
  "半山",
  "山頂",
  "太平山",
  "銅鑼灣",
  "跑馬地",
  "大坑",
  "天后",
  "北角",
  "炮台山",
  "鰂魚涌",
  "太古",
  "西灣河",
  "筲箕灣",
  "杏花邨",
  "柴灣",
  "小西灣",
  "香港仔",
  "鴨脷洲",
  "黃竹坑",
  "海洋公園",
  "壽臣山",
  "深水灣",
  "淺水灣",
  "赤柱",
  "石澳",
  "大潭",
  "薄扶林",
  "數碼港",
  "華富",
  "田灣",
  "香港仔隧道",
  "中環灣仔繞道",
  "林士街天橋",
  "干諾道",
  "夏慤道",
  "告士打道",
  "維多利亞公園",
  "金鐘道",
  "皇后大道東",
  "皇后大道中",
  "皇后大道西",
  "德輔道",
  "堅尼地道",
  "司徒拔道",
  "黃泥涌峽",
  "香港島",
  "hong kong island",
  "hk island",
  "central and western",
  "central & western",
  "wan chai",
  "wanchai",
  "southern district",
  "eastern district",
  "central",
  "admiralty",
  "sheung wan",
  "sai ying pun",
  "kennedy town",
  "sai wan",
  "mid-levels",
  "mid levels",
  "the peak",
  "victoria peak",
  "causeway bay",
  "happy valley",
  "tai hang",
  "tin hau",
  "north point",
  "fortress hill",
  "quarry bay",
  "sai wan ho",
  "shau kei wan",
  "chai wan",
  "siu sai wan",
  "aberdeen",
  "ap lei chau",
  "wong chuk hang",
  "ocean park",
  "deep water bay",
  "repulse bay",
  "stanley",
  "shek o",
  "tai tam",
  "pok fu lam",
  "pokfulam",
  "cyberport",
  "island eastern corridor",
  "aberdeen tunnel",
  "gloucester road",
  "harcourt road",
  "connaught road",
  "des voeux road",
  "queen's road",
  "stubbs road",
  "wong nai chung gap",
  "central-wan chai bypass",
  "central wan chai bypass",
];

const KLN_KEYWORDS = [
  "九龍",
  "油尖旺",
  "深水埗",
  "九龍城",
  "黃大仙",
  "觀塘",
  "尖沙咀",
  "尖沙嘴",
  "旺角",
  "油麻地",
  "佐敦",
  "太子",
  "大角咀",
  "大角嘴",
  "紅磡",
  "土瓜灣",
  "何文田",
  "九龍塘",
  "九龍灣",
  "啟德",
  "新蒲崗",
  "鑽石山",
  "樂富",
  "橫頭磡",
  "慈雲山",
  "彩虹",
  "牛池灣",
  "牛頭角",
  "藍田",
  "油塘",
  "鯉魚門",
  "秀茂坪",
  "順利",
  "茶果嶺",
  "麗港城",
  "美孚",
  "荔枝角",
  "長沙灣",
  "石硤尾",
  "又一村",
  "西九龍",
  "柯士甸",
  "黃埔",
  "馬頭圍",
  "馬頭角",
  "宋皇臺",
  "彌敦道",
  "加士居道",
  "漆咸道",
  "窩打老道",
  "公主道",
  "龍翔道",
  "觀塘道",
  "觀塘繞道",
  "東九龍走廊",
  "西九龍走廊",
  "呈祥道",
  "荔枝角道",
  "長沙灣道",
  "界限街",
  "亞皆老街",
  "太子道",
  "彩虹道",
  "啟德隧道",
  "kowloon",
  "yau tsim mong",
  "sham shui po",
  "kowloon city",
  "wong tai sin",
  "kwun tong",
  "tsim sha tsui",
  "tst",
  "mong kok",
  "mongkok",
  "yau ma tei",
  "jordan",
  "prince edward",
  "tai kok tsui",
  "hung hom",
  "hunghom",
  "to kwa wan",
  "ho man tin",
  "kowloon tong",
  "kowloon bay",
  "kai tak",
  "san po kong",
  "diamond hill",
  "lok fu",
  "tsz wan shan",
  "choi hung",
  "ngau chi wan",
  "ngau tau kok",
  "lam tin",
  "yau tong",
  "lei yue mun",
  "sau mau ping",
  "mei foo",
  "lai chi kok",
  "cheung sha wan",
  "shek kip mei",
  "west kowloon",
  "austin",
  "whampoa",
  "nathan road",
  "gascoigne road",
  "chatham road",
  "waterloo road",
  "princess margaret road",
  "lung cheung road",
  "kwun tong road",
  "kwun tong bypass",
  "boundary street",
  "argyle street",
  "prince edward road",
];

const NT_KEYWORDS = [
  "新界",
  "荃灣",
  "屯門",
  "元朗",
  "北區",
  "大埔",
  "沙田",
  "西貢",
  "葵青",
  "離島",
  "葵涌",
  "青衣",
  "將軍澳",
  "調景嶺",
  "坑口",
  "寶琳",
  "康城",
  "馬鞍山",
  "大圍",
  "火炭",
  "馬料水",
  "科學園",
  "中文大學",
  "粉嶺",
  "上水",
  "打鼓嶺",
  "沙頭角",
  "文錦渡",
  "落馬洲",
  "古洞",
  "天水圍",
  "洪水橋",
  "廈村",
  "流浮山",
  "錦田",
  "八鄉",
  "石崗",
  "大欖",
  "屯門公路",
  "元朗公路",
  "青朗公路",
  "吐露港",
  "粉嶺公路",
  "大埔公路",
  "西沙",
  "烏溪沙",
  "第一城",
  "小瀝源",
  "圓洲角",
  "城門隧道",
  "大欖隧道",
  "青馬",
  "馬灣",
  "迪士尼",
  "欣澳",
  "東涌",
  "大嶼山",
  "赤鱲角",
  "香港國際機場",
  "港珠澳",
  "屯赤",
  "北大嶼山",
  "愉景灣",
  "梅窩",
  "大澳",
  "昂坪",
  "小蠔灣",
  "青嶼幹線",
  "長青隧道",
  "南灣隧道",
  "將軍澳跨灣",
  "清水灣",
  "香港科技大學",
  "深圳灣",
  "屯門赤鱲角",
  "大帽山",
  "林錦公路",
  "荃錦公路",
  "新田",
  "米埔",
  "濕地公園",
  "白石角",
  "長洲",
  "坪洲",
  "南丫",
  "new territories",
  "tsuen wan",
  "tuen mun",
  "yuen long",
  "tai po",
  "sha tin",
  "shatin",
  "sai kung",
  "kwai tsing",
  "kwai chung",
  "tsing yi",
  "tseung kwan o",
  "tko",
  "hang hau",
  "po lam",
  "lohas park",
  "ma on shan",
  "tai wai",
  "fo tan",
  "fanling",
  "sheung shui",
  "tin shui wai",
  "tung chung",
  "lantau",
  "chek lap kok",
  "hong kong international airport",
  "hkia",
  "discovery bay",
  "disneyland",
  "ma wan",
  "tai lam",
  "shing mun",
  "tolo highway",
  "tolo harbour",
  "islands district",
  "clear water bay",
  "science park",
  "chinese university",
  "cuhk",
  "hkust",
  "sai sha",
  "wu kai sha",
  "lok ma chau",
  "sha tau kok",
  "man kam to",
  "san tin",
  "mai po",
  "kam tin",
  "pat heung",
  "shek kong",
  "hung shui kiu",
  "ha tsuen",
  "lau fau shan",
  "fanling highway",
  "tuen mun road",
  "yuen long highway",
  "north lantau",
  "shenzhen bay",
  "tai mo shan",
  "cheung chau",
  "peng chau",
  "lamma",
  "mui wo",
  "tai o",
  "ngong ping",
  "sunny bay",
  "siu ho wan",
  "tuen mun-chek lap kok",
  "hong kong-zhuhai-macao",
  "tseung kwan o cross bay",
];

function collapseWs(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function firstNonEmpty(...values: string[]): string {
  for (const value of values) {
    const cleaned = collapseWs(value);
    if (cleaned) {
      return cleaned;
    }
  }
  return "";
}

function hasKeyword(haystack: string, keyword: string): boolean {
  if (!keyword) {
    return false;
  }
  if (/[\u4e00-\u9fff]/.test(keyword)) {
    return haystack.includes(keyword);
  }
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^A-Za-z])${escaped}(?:$|[^A-Za-z])`, "i").test(haystack);
}

function stripCrossRegion(text: string): string {
  let next = text;
  for (const phrase of CROSS_REGION_PHRASES) {
    if (/[\u4e00-\u9fff]/.test(phrase)) {
      next = next.split(phrase).join(" ");
    } else {
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      next = next.replace(new RegExp(escaped, "gi"), " ");
    }
  }
  return next;
}

function classifyRegion(...parts: string[]): RegionCode {
  const original = collapseWs(parts.filter(Boolean).join(" "));
  if (!original) {
    return "ALL";
  }
  const lower = original.toLowerCase();
  if (TERRITORY_WIDE.some((kw) => hasKeyword(lower, kw) || original.includes(kw))) {
    return "ALL";
  }

  const haystack = stripCrossRegion(original);
  const hki = HKI_KEYWORDS.some((kw) => hasKeyword(haystack, kw));
  const kln = KLN_KEYWORDS.some((kw) => hasKeyword(haystack, kw));
  const nt = NT_KEYWORDS.some((kw) => hasKeyword(haystack, kw));
  const hitCount = Number(hki) + Number(kln) + Number(nt);
  if (hitCount === 1) {
    if (hki) return "HKI";
    if (kln) return "KLN";
    return "NT";
  }
  return "ALL";
}

function withHktOffset(dateStr: string): string {
  const value = collapseWs(dateStr);
  if (!value) {
    return "";
  }
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) {
    return value;
  }
  if (value.includes("T")) {
    return `${value}+08:00`;
  }
  if (value.includes(" ")) {
    return `${value.replace(" ", "T")}+08:00`;
  }
  return `${value}+08:00`;
}

function latestUpdatedAt(dates: string[]): string {
  let bestValue = "";
  let bestTs = Number.NEGATIVE_INFINITY;
  for (const date of dates) {
    const stamped = withHktOffset(date);
    if (!stamped) {
      continue;
    }
    const ts = Date.parse(stamped);
    if (Number.isFinite(ts) && ts >= bestTs) {
      bestTs = ts;
      bestValue = stamped;
    } else if (bestTs === Number.NEGATIVE_INFINITY && !bestValue) {
      bestValue = stamped;
    }
  }
  return bestValue || new Date().toISOString();
}

export const onRequestOptions: PagesFunction = (context) => {
  return handleCorsOptions(context);
};

export const onRequestGet: PagesFunction = (context) => {
  return withEdgeCache(
    context,
    { browserTtlSeconds: 60, edgeTtlSeconds: 60 },
    async () => {
      try {
        const upstream = await fetch(UPSTREAM, {
          headers: {
            Accept: "application/xml, text/xml",
            "User-Agent": "Mozilla/5.0 (compatible; HKLiveTrafficMap/1.0)",
            "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
          },
        });
        if (!upstream.ok) {
          return jsonResponse(
            { error: `Upstream traffic news XML failed (${upstream.status})` },
            502,
          );
        }

        const xml = await upstream.text();
        const items: Array<{
          id: string;
          title: string;
          description: string;
          region: RegionCode;
          date: string;
          status: string;
        }> = [];
        const dates: string[] = [];

        extractTags(xml, "message").forEach((block, index) => {
          const incidentNumber = extractTagText(block, "INCIDENT_NUMBER");
          const idRaw = extractTagText(block, "ID");
          const headingCn = extractTagText(block, "INCIDENT_HEADING_CN");
          const headingEn = extractTagText(block, "INCIDENT_HEADING_EN");
          const detailCn = extractTagText(block, "INCIDENT_DETAIL_CN");
          const detailEn = extractTagText(block, "INCIDENT_DETAIL_EN");
          const locationCn = extractTagText(block, "LOCATION_CN");
          const locationEn = extractTagText(block, "LOCATION_EN");
          const districtCn = extractTagText(block, "DISTRICT_CN");
          const districtEn = extractTagText(block, "DISTRICT_EN");
          const contentCn = extractTagText(block, "CONTENT_CN");
          const contentEn = extractTagText(block, "CONTENT_EN");
          const date = extractTagText(block, "ANNOUNCEMENT_DATE");
          const status = firstNonEmpty(
            extractTagText(block, "INCIDENT_STATUS_CN"),
            extractTagText(block, "INCIDENT_STATUS_EN"),
          );

          const id = firstNonEmpty(idRaw, incidentNumber, `news-${index + 1}`);
          const title = firstNonEmpty(
            detailCn,
            locationCn,
            headingCn,
            detailEn,
            locationEn,
            headingEn,
            id,
          );
          const description = firstNonEmpty(contentCn, contentEn);
          const region = classifyRegion(
            districtCn,
            districtEn,
            locationCn,
            locationEn,
            contentCn,
            contentEn,
          );

          if (date) {
            dates.push(date);
          }

          items.push({
            id,
            title,
            description,
            region,
            date,
            status,
          });
        });

        return jsonResponse({ updatedAt: latestUpdatedAt(dates), items }, 200);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Upstream traffic news fetch failed";
        return jsonResponse({ error: message }, 502);
      }
    },
  );
};
