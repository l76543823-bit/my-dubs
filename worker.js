// n5b00000 dynamic Nuvio addon
// Set TMDB_API_KEY as a Cloudflare Worker secret before deploying.

const ARABIC_CATALOG = {};

const EGYDEAD_BASE = "https://tv11.egydead.live";

function htmlText(value) {
  return String(value || "").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&#039;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ").trim();
}
function toEgyId(url) {
  return "egydead:" + btoa(unescape(encodeURIComponent(url))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromEgyId(id) {
  const raw = id.slice("egydead:".length).replace(/-/g, "+").replace(/_/g, "/");
  return decodeURIComponent(escape(atob(raw)));
}
async function fetchEgyPage(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; n5b00000/1.0)", "Accept": "text/html,application/xhtml+xml" },
    redirect: "follow"
  });
  if (!response.ok) throw new Error("EGYDead HTTP " + response.status);
  return { html: await response.text(), url: response.url };
}
function egyLinks(html, base) {
  const out = [];
  const re = /<a\b([^>]*)href=["']([^"'#]+)["']([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    let href;
    try { href = new URL(m[2], base); } catch { continue; }
    if (href.hostname !== new URL(EGYDEAD_BASE).hostname) continue;
    const title = htmlText(m[4]) || htmlText((m[1] + " " + m[3]).match(/title=["']([^"']+)/i)?.[1]);
    if (!title || title.length < 3) continue;
    out.push({ url: href.href, title });
  }
  return out;
}
async function getEgydeadCatalog() {
  const categoryBases = [
    EGYDEAD_BASE + "/series-category/cartoon-series-dubbed/",
    EGYDEAD_BASE + "/type/animation/"
  ];
  const queue = [...categoryBases];
  const visitedPages = new Set();
  const metasByUrl = new Map();

  // Follow pagination links published by EGYDead itself rather than guessing page URLs.
  while (queue.length && visitedPages.size < 100) {
    const batch = queue.splice(0, 8).filter(url => !visitedPages.has(url));
    if (!batch.length) continue;
    const pages = await Promise.all(batch.map(async url => {
      visitedPages.add(url);
      try { return await fetchEgyPage(url); } catch { return null; }
    }));
    for (const page of pages.filter(Boolean)) {
      const links = egyLinks(page.html, page.url);
      for (const link of links) {
        const path = new URL(link.url).pathname;
        if (/\/(series-category|type)\/|\/(tag|category|author)\//i.test(path)) continue;
        const title = link.title;
        // Keep series/cartoon entries only; exclude films and anime entries.
        if (!/(كرتون|مسلسل)/i.test(title)) continue;
        if (/(فيلم|افلام|أنمي|انمي)/i.test(title)) continue;
        if (!/(مدبلج|مدبلجة|كرتون)/i.test(title)) continue;
        if (!metasByUrl.has(link.url)) {
          metasByUrl.set(link.url, {
            id: toEgyId(link.url),
            type: "series",
            name: title,
            description: "كرتون من فهرس إيجي ديد."
          });
        }
      }
      const pagination = /href=["']([^"']*(?:[?&]page=\d+|\/page\/\d+\/)[^"']*)["']/gi;
      let match;
      while ((match = pagination.exec(page.html))) {
        try {
          const next = new URL(match[1].replace(/&amp;/g, "&"), page.url);
          if (next.hostname === new URL(EGYDEAD_BASE).hostname &&
              !visitedPages.has(next.href) && !queue.includes(next.href)) queue.push(next.href);
        } catch {}
      }
    }
  }
  return { metas: [...metasByUrl.values()] };
}
async function getEgydeadMeta(id) {
  const url = fromEgyId(id);
  if (new URL(url).hostname !== new URL(EGYDEAD_BASE).hostname) return { meta: null };
  const page = await fetchEgyPage(url);
  const links = egyLinks(page.html, page.url).filter(x =>
    /episode|الحلقة|حلقة/i.test(x.url + " " + x.title) && x.url !== page.url
  );
  const seen = new Set();
  const videos = links.filter(x => {
    if (seen.has(x.url)) return false;
    seen.add(x.url);
    return true;
  }).map((x, i) => ({
    id: toEgyId(x.url), title: x.title, season: 1, episode: i + 1
  }));
  return { meta: {
    id, type: "series",
    name: htmlText(page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]) || "كرتون مدبلج",
    description: "حلقات من صفحة إيجي ديد.",
    videos
  }};
}
async function getEgydeadStreams(id) {
  const url = fromEgyId(id);
  if (new URL(url).hostname !== new URL(EGYDEAD_BASE).hostname) return { streams: [] };
  const page = await fetchEgyPage(url);
  const found = [];
  const re = /<(?:iframe|video|source)\b[^>]*(?:src|data-src)=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(page.html))) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, "&"), page.url);
      if (u.protocol === "https:" || u.protocol === "http:") found.push(u.href);
    } catch {}
  }
  return { streams: [...new Set(found)].map((u, i) => ({
    name: "EGYDead", title: "مشغل إيجي ديد " + (i + 1), url: u,
    behaviorHints: { notWebReady: false }
  })) };
}



const ARCHIVE_SEARCH = "https://archive.org/advancedsearch.php";
const ARCHIVE_LICENSE_OK = value => {
  const license = String(value || "").toLowerCase();
  return license.includes("creativecommons.org/publicdomain/zero") ||
    license.includes("creativecommons.org/licenses/by/") ||
    license.includes("creativecommons.org/licenses/by-sa/") ||
    license.includes("creativecommons.org/licenses/publicdomain/");
};
function archiveId(identifier) { return "archive:" + identifier; }
function archiveDubbed(doc) {
  const text = [doc.title, doc.description, doc.subject, doc.language].flat()
    .join(" ").toLowerCase();
  const language = [doc.language].flat().join(" ").toLowerCase();
  return (language.includes("arabic") || language.includes("عربي")) &&
    /(dubbed|arabic dub|مدبلج|مدبلجة|باللغة العربية|بالعربية)/i.test(text);
}
async function getArchiveCatalog(skip = 0) {
  const page = Math.floor(Math.max(0, skip) / 50) + 1;
  const q = 'mediatype:movies AND (title:cartoon OR title:animation OR subject:animation OR title:كرتون)';
  const url = new URL(ARCHIVE_SEARCH);
  url.searchParams.set("q", q);
  url.searchParams.set("output", "json");
  url.searchParams.set("rows", "50");
  url.searchParams.set("page", String(page));
  ["identifier","title","description","year","licenseurl","language","subject"].forEach(k => url.searchParams.append("fl[]", k));
  const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Archive.org search HTTP " + response.status);
  const data = await response.json();
  const metas = (data.response?.docs || []).filter(doc =>
    doc.identifier && Number(doc.year) >= 2001 &&
    ARCHIVE_LICENSE_OK(doc.licenseurl) && archiveDubbed(doc)
  ).map(doc => ({
    id: archiveId(doc.identifier),
    type: "series",
    name: doc.title || doc.identifier,
    description: "Archive.org • " + (doc.year || "") + " • ترخيص مفتوح معلن (" + doc.licenseurl + ")"
  }));
  return { metas };
}
async function getArchiveItem(identifier) {
  const response = await fetch("https://archive.org/metadata/" + encodeURIComponent(identifier), {
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Archive.org metadata HTTP " + response.status);
  const data = await response.json();
  const meta = data.metadata || {};
  if (!ARCHIVE_LICENSE_OK(meta.licenseurl) || !archiveDubbed({
    title: meta.title, description: meta.description, subject: meta.subject, language: meta.language
  }) || Number(meta.year) < 2001) return null;
  return data;
}
async function getArchiveMeta(identifier) {
  const data = await getArchiveItem(identifier);
  if (!data) return { meta: null };
  const files = (data.files || []).filter(file =>
    !file.private && /\.(mp4|webm|m4v)$/i.test(file.name || "") &&
    (!file.format || /mpeg4|h\.264|webm|quicktime/i.test(file.format))
  );
  const videos = files.slice(0, 100).map((file, index) => ({
    id: "archive:" + identifier + ":" + index,
    title: file.name,
    season: 1,
    episode: index + 1
  }));
  return { meta: {
    id: archiveId(identifier), type: "series",
    name: data.metadata.title || identifier,
    description: "Archive.org • " + (data.metadata.year || "") + " • ترخيص مفتوح معلن",
    videos
  }};
}
async function getArchiveStreams(rawId) {
  const match = rawId.match(/^archive:([^:]+):(\d+)$/);
  if (!match) return { streams: [] };
  const data = await getArchiveItem(match[1]);
  if (!data) return { streams: [] };
  const file = (data.files || []).filter(f =>
    !f.private && /\.(mp4|webm|m4v)$/i.test(f.name || "") &&
    (!f.format || /mpeg4|h\.264|webm|quicktime/i.test(f.format))
  )[Number(match[2])];
  if (!file) return { streams: [] };
  return { streams: [{
    name: "Internet Archive",
    title: "Archive.org • " + (file.name || "Video"),
    url: "https://archive.org/download/" + encodeURIComponent(match[1]) + "/" + encodeURIComponent(file.name),
    behaviorHints: { notWebReady: false }
  }]};
}
\nconst FEATURED_VIDEOS = [
  {
    id: "official:gumball-sources",
    name: "عالم غامبول المدهش - مصادر مشاهدة رسمية",
    description: "صفحات مشاهدة رسمية تعرض حلقات من المسلسل (ليست كل المواسم مضمونة): OSN+: https://osnplus.com/ar-sd/series/the-amazing-world-of-gumball-40602 • Apple TV عُمان: https://tv.apple.com/om/show/the-amazing-world-of-gumball/umc.cmc.2kuskm7qkyoepme6044n107ym"
  },
  { id: "youtube:spacetoon-bubu-s2", name: "بوبو والبومات الصغار - الموسم 2", description: "الحلقة الأولى منشورة على قناة سبيستون الرسمية بالعربية.", youtubeId: "71Zk8iuGZi8", channel: "Spacetoon Official" },
  { id: "youtube:spacetoon-katuri", name: "كاتوري - مجموعة الحلقات الأولى", description: "مجموعة حلقات منشورة على قناة سبيستون الرسمية بالعربية.", youtubeId: "hIt-SOc1GMQ", channel: "Spacetoon Official" },
  { id: "youtube:0RQL9Mr_9Us", name: "وقت المغامرة", description: "حلقتان مدبلجتان بالعربية من قناة كرتون نتورك العربية.", youtubeId: "0RQL9Mr_9Us", channel: "Cartoon Network MENA" },
  {
    id: "youtube:ben10-arabic-collection",
    name: "بن 10 - حلقات منفصلة من الفيديو الرسمي",
    description: "فيديو رسمي من كرتون نتورك MENA يحتوي فصول حلقات منفصلة. أوقات البداية مأخوذة من فهرس الفيديو؛ ليس كل المسلسل.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "NXnL8BNeO1o", title: "بن اللطيف", season: 0, episode: 1, startSeconds: 19 },
      { youtubeId: "NXnL8BNeO1o", title: "بيت المرح", season: 0, episode: 2, startSeconds: 632 },
      { youtubeId: "NXnL8BNeO1o", title: "كسارة الأشجار", season: 0, episode: 3, startSeconds: 1245 },
      { youtubeId: "NXnL8BNeO1o", title: "طوق الحيوانات", season: 0, episode: 4, startSeconds: 1861 },
      { youtubeId: "NXnL8BNeO1o", title: "مرح طوكيو - الجزء الأول: الحشرة العملاقة", season: 0, episode: 5, startSeconds: 2475 },
      { youtubeId: "NXnL8BNeO1o", title: "مرح طوكيو - الجزء الثاني: فلنلعب سلامر", season: 0, episode: 6, startSeconds: 3091 },
      { youtubeId: "NXnL8BNeO1o", title: "ملكة النحل", season: 0, episode: 7, startSeconds: 3706 },
      { youtubeId: "NXnL8BNeO1o", title: "البحيرة العظيمة", season: 0, episode: 8, startSeconds: 4935 },
      { youtubeId: "NXnL8BNeO1o", title: "سباق الطين", season: 0, episode: 9, startSeconds: 5550 }
    ]
  },
  { id: "youtube:bqAKAMHfXDQ", name: "عالم غامبول المدهش", description: "حلقة عربية من قناة كرتون نتورك العربية.", youtubeId: "bqAKAMHfXDQ", channel: "Cartoon Network MENA" },
  { id: "youtube:npTzb_0Jf6E", name: "العرض العادي", description: "مختارات من الموسم الخامس بالعربية من قناة كرتون نتورك العربية.", youtubeId: "npTzb_0Jf6E", channel: "Cartoon Network MENA" },
  { id: "youtube:zCN60Njk9HU", name: "سبونج بوب", description: "ساعة من حلقات سبونج بوب من قناة نيكلوديون العربية.", youtubeId: "zCN60Njk9HU", channel: "Nickelodeon Arabia" },
  {
    id: "youtube:miraculous-ar",
    name: "ميراكولوس - الدعسوقة والقط الأسود",
    description: "حلقات كاملة مدبلجة بالعربية من القناة الرسمية.",
    channel: "Miraculous Arabic",
    episodes: [
      { youtubeId: "ivi7v-lowKE", title: "تطور", season: 5, episode: 1 },
      { youtubeId: "-IMTWiEnOXA", title: "اللقاء", season: 5, episode: 8 }
    ]
  }
  ,
  {
    id: "youtube:clarence-company-man",
    name: "كلارنس",
    description: "حلقة كاملة مدبلجة بالعربية من قناة كرتون نتورك MENA الرسمية.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "9CA1ByDM8vM", title: "رجل الشركة", season: 1, episode: 1 }
    ]
  },
  {
    id: "youtube:craig-season-one",
    name: "كريغ من الجدول - الموسم الأول",
    description: "فيديو رسمي يجمع حلقتين محددتين من الموسم الأول؛ لا يمثل الموسم كاملاً.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "NnO0XhTWD9M", title: "رغبة للاستكشاف", season: 1, episode: 1, startSeconds: 21 },
      { youtubeId: "NnO0XhTWD9M", title: "البحث المنفرد", season: 1, episode: 2, startSeconds: 639 }
    ]
  },
  {
    id: "youtube:gumball-homework-ar",
    name: "عالم غامبول المدهش - الواجب",
    description: "حلقة كاملة منشورة على قناة كرتون نتورك MENA الرسمية بتاريخ 4 ديسمبر 2026.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "WfRWEricbPA", title: "الواجب", season: 0, episode: 1 }
    ]
  }
  ,
  {
    id: "youtube:regular-show-s1-ar",
    name: "العرض العادي - الموسم الأول",
    description: "فيديو رسمي بالعربية يجمع الحلقة الأولى والأخيرة من الموسم الأول؛ ليس الموسم كاملاً.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "IVeTUgayZ78", title: "القوة + مورديكاي وريجبيز (فيديو تجميعي)", season: 1, episode: 1 }
    ]
  },
  {
    id: "youtube:regular-show-s2-ar",
    name: "العرض العادي - الموسم الثاني",
    description: "فيديو رسمي بالعربية يجمع الحلقة الأولى والأخيرة من الموسم الثاني؛ ليس الموسم كاملاً.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "-qcx5-lu8NY", title: "نهارك سعيد + فيديو الكاريوكي (فيديو تجميعي)", season: 2, episode: 1 }
    ]
  },
  {
    id: "youtube:gumball-unfollow-ar",
    name: "عالم غامبول المدهش",
    description: "حلقة كاملة مدبلجة بالعربية من قناة كرتون نتورك MENA الرسمية.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "jUyl5LsQjco", title: "إلغاء المتابعة", season: 1, episode: 2 }
    ]
  }
  ,
  {
    id: "youtube:ben10-neural-invasion-ar",
    name: "بن 10 - الغزو العصبي",
    description: "حلقة كاملة مجمعة الأجزاء، منشورة على قناة Cartoon Network MENA الرسمية. الموسم ورقم الحلقة غير محددين في المصدر.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "Ziwtm9zLXdU", title: "الغزو العصبي - جميع أجزاء الحلقة", season: 0, episode: 1 }
    ]
  },
  {
    id: "youtube:gumball-punishment-ar",
    name: "عالم غامبول المدهش - العقاب",
    description: "حلقة عربية منشورة على قناة Cartoon Network MENA الرسمية. الموسم ورقم الحلقة غير محددين في المصدر.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "m0Hs8IYTZ3g", title: "العقاب", season: 0, episode: 1 }
    ]
  },
  {
    id: "youtube:gumball-team-ar",
    name: "عالم غامبول المدهش - الفريق",
    description: "حلقة عربية منشورة على قناة Cartoon Network MENA الرسمية. الموسم ورقم الحلقة غير محددين في المصدر.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "LruQnlA89Sw", title: "الفريق", season: 0, episode: 1 }
    ]
  },
  {
    id: "youtube:gumball-grill-ar",
    name: "عالم غامبول المدهش - الشوي",
    description: "حلقة عربية منشورة على قناة Cartoon Network MENA الرسمية. الموسم ورقم الحلقة غير محددين في المصدر.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "4DElVVp1nsI", title: "الشوي", season: 0, episode: 1 }
    ]
  }
  ,
  {
    id: "youtube:ttg-batman-birthday-ar",
    name: "أبطال التايتنز، انطلقوا!",
    description: "حلقة كاملة مدبلجة بالعربية من قناة كرتون نتورك MENA الرسمية؛ رقم الموسم والحلقة غير محدد.",
    channel: "Cartoon Network MENA",
    episodes: [
      { youtubeId: "5EUnMVO1rFA", title: "عيد ميلاد باتمان", season: 0, episode: 1 }
    ]
  }
];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
  "Cache-Control": "public, max-age=300"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }
  });
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

async function tmdb(path, env, params = {}) {
  if (!env.TMDB_API_KEY) throw new Error("TMDB_API_KEY secret is missing");
  const url = new URL("https://api.themoviedb.org/3" + path);
  url.searchParams.set("api_key", env.TMDB_API_KEY);
  url.searchParams.set("language", "ar");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("TMDB HTTP " + response.status);
  return response.json();
}

function isWesternAnimation(details) {
  const genres = Array.isArray(details.genres) ? details.genres.map(g => Number(g.id)) : [];
  const isAnimation = genres.includes(16);
  const isJapanese = details.original_language === "ja" ||
    (Array.isArray(details.origin_country) && details.origin_country.includes("JP"));
  return isAnimation && !isJapanese;
}

function getSearchValue(extra) {
  const params = new URLSearchParams(extra || "");
  return (params.get("search") || "").trim();
}

const CURATED_CARTOON_IDS = [
  4686, 37606, 15260, 31132, 604, 246, 3234, 902, 4507, 2660,
  1252, 537, 2287, 9282, 1715, 1198, 10512, 33468, 31109, 32618,
  33454, 32692, 33450, 32718, 31140, 31917, 4629, 4628, 31228, 61602
];

async function getCuratedCartoons(env) {
  const results = await Promise.all(CURATED_CARTOON_IDS.map(async id => {
    try {
      const item = await tmdb("/tv/" + id, env);
      if (!isWesternAnimation(item)) return null;
      const year = Number((item.first_air_date || "").slice(0, 4));
      if (!year || year < 2001) return null;
      return {
        id: "tmdb:" + item.id,
        type: "series",
        name: item.name || item.original_name || "كرتون",
        poster: item.poster_path ? "https://image.tmdb.org/t/p/w500" + item.poster_path : undefined,
        background: item.backdrop_path ? "https://image.tmdb.org/t/p/w1280" + item.backdrop_path : undefined,
        description: item.overview || "",
        releaseInfo: String(year),
        genres: (item.genres || []).map(g => g.name)
      };
    } catch (_) { return null; }
  }));
  return { metas: results.filter(Boolean) };
}

async function getAllCartoons(skip, env) {
  const page = Math.floor(Math.max(0, Number(skip) || 0) / 20) + 1;
  const found = await tmdb("/discover/tv", env, {
    with_genres: 16,
    "first_air_date.gte": "2001-01-01",
    "first_air_date.lte": "2026-12-14",
    sort_by: "popularity.desc",
    include_adult: false,
    page
  });
  const metas = (found.results || []).filter(item =>
    item.first_air_date &&
    Number(item.first_air_date.slice(0, 4)) >= 2001 &&
    item.original_language !== "ja" &&
    !(Array.isArray(item.origin_country) && item.origin_country.includes("JP"))
  ).map(item => ({
    id: "tmdb:" + item.id,
    type: "series",
    name: item.name || item.original_name || "Untitled",
    poster: item.poster_path ? "https://image.tmdb.org/t/p/w500" + item.poster_path : undefined,
    background: item.backdrop_path ? "https://image.tmdb.org/t/p/w1280" + item.backdrop_path : undefined,
    description: item.overview || "",
    releaseInfo: item.first_air_date.slice(0, 4),
    genres: ["Animation"]
  }));
  return { metas };
}

async function searchCatalog(type, query, skip, env) {
  if (!query) return { metas: [] };
  const endpoint = type === "series" ? "/search/tv" : "/search/movie";
  const page = Math.floor(skip / 20) + 1;
  const found = await tmdb(endpoint, env, {
    query, page, include_adult: false
  });
  const candidates = (found.results || []).slice(0, 20);
  const metas = await Promise.all(candidates.map(async item => {
    try {
      const details = await tmdb(
        (type === "series" ? "/tv/" : "/movie/") + item.id,
        env
      );
      if (!isWesternAnimation(details)) return null;
      const firstAir = type === "series" ? details.first_air_date : details.release_date;
      if (!firstAir || Number(firstAir.slice(0, 4)) < 2001) return null;
      const title = type === "series"
        ? (details.name || details.original_name)
        : (details.title || details.original_title);
      const date = type === "series" ? details.first_air_date : details.release_date;
      return {
        id: "tmdb:" + item.id,
        type,
        name: title || "Untitled",
        poster: details.poster_path ? "https://image.tmdb.org/t/p/w500" + details.poster_path : undefined,
        background: details.backdrop_path ? "https://image.tmdb.org/t/p/w1280" + details.backdrop_path : undefined,
        description: details.overview || "",
        releaseInfo: date ? date.slice(0, 4) : "",
        genres: (details.genres || []).map(g => g.name)
      };
    } catch (_) { return null; }
  }));
  return { metas: metas.filter(Boolean) };
}

async function getMeta(type, rawId, env) {
  const decodedId = decode(rawId);
  if (decodedId.startsWith("egydead:")) return getEgydeadMeta(decodedId);
  if (decodedId.startsWith("archive:")) return getArchiveMeta(decodedId.slice("archive:".length));
  if (decodedId === "official:gumball-sources") {
    const gumballVideos = FEATURED_VIDEOS
      .filter(item => /^youtube:gumball-/.test(item.id) || item.id === "youtube:bqAKAMHfXDQ")
      .flatMap(item => (item.episodes || [{
        youtubeId: item.youtubeId,
        title: "حلقة غامبول منشورة على قناة كرتون نتورك MENA",
        season: 0,
        episode: 1
      }]).filter(ep => ep.youtubeId).map(ep => ({
        id: "youtube:" + ep.youtubeId + ":" + ep.season + ":" + ep.episode,
        title: ep.title,
        season: Number(ep.season) || 0,
        episode: Number(ep.episode) || 0
      })));
    const seenGumballVideos = new Set();
    const videos = gumballVideos.filter(video => {
      if (seenGumballVideos.has(video.id)) return false;
      seenGumballVideos.add(video.id);
      return true;
    });
    return { meta: {
      id: decodedId,
      type: "series",
      name: "عالم غامبول المدهش - الحلقات والمصادر الرسمية",
      description: "صفحة موحدة تجمع الحلقات العربية المنشورة رسميًا المتاحة في الإضافة، مع صفحات المواسم على OSN+ وApple TV. لا تمثل القائمة جميع حلقات المسلسل. OSN+: https://osnplus.com/en-om/series/the-amazing-world-of-gumball-40602 • Apple TV عُمان: https://tv.apple.com/om/show/the-amazing-world-of-gumball/umc.cmc.2kuskm7qkyoepme6044n107ym",
      videos
    }};
  }
  if (decodedId.startsWith("youtube:")) {
    const video = FEATURED_VIDEOS.find(item => item.id === decodedId);
    if (!video) return { meta: null };
    return { meta: {
      id: video.id,
      type: "series",
      name: video.name,
      description: video.description + " المصدر: " + video.channel,
      videos: (video.episodes || [{ youtubeId: video.youtubeId, title: "مشاهدة الفيديو المدبلج", season: 1, episode: 1 }])
        .map(ep => ({
          id: "youtube:" + ep.youtubeId + ":" + ep.season + ":" + ep.episode,
          title: ep.title,
          season: ep.season,
          episode: ep.episode
        }))
    }};
  }
  const id = decodedId.replace(/^tmdb:/i, "").split(":")[0];
  if (!/^\d+$/.test(id)) return { meta: null };
  const details = await tmdb((type === "series" ? "/tv/" : "/movie/") + id, env);
  if (!isWesternAnimation(details)) return { meta: null };

  const name = type === "series"
    ? (details.name || details.original_name)
    : (details.title || details.original_title);
  const date = type === "series" ? details.first_air_date : details.release_date;
  const meta = {
    id: "tmdb:" + id,
    type,
    name: name || "Untitled",
    poster: details.poster_path ? "https://image.tmdb.org/t/p/w500" + details.poster_path : undefined,
    background: details.backdrop_path ? "https://image.tmdb.org/t/p/w1280" + details.backdrop_path : undefined,
    description: details.overview || "",
    releaseInfo: date ? date.slice(0, 4) : "",
    genres: (details.genres || []).map(g => g.name),
    videos: []
  };

  if (type === "series") {
    const seasons = (details.seasons || []).filter(s => Number(s.season_number) >= 0);
    const seasonData = await Promise.all(seasons.map(async season => {
      try {
        const data = await tmdb("/tv/" + id + "/season/" + season.season_number, env);
        return (data.episodes || []).map(ep => ({
          id: "tmdb:" + id + ":" + season.season_number + ":" + ep.episode_number,
          title: ep.name || ("Episode " + ep.episode_number),
          season: season.season_number,
          episode: ep.episode_number,
          released: ep.air_date || undefined,
          overview: ep.overview || ""
        }));
      } catch (_) { return []; }
    }));
    meta.videos = seasonData.flat();
  }
  return { meta };
}

async function getStreams(rawId, type) {
  const decodedId = decode(rawId);
  if (decodedId.startsWith("egydead:")) return getEgydeadStreams(decodedId);
  if (decodedId.startsWith("archive:")) return getArchiveStreams(decodedId);
  const youtubeMatch = decodedId.match(/^youtube:([A-Za-z0-9_-]+):(\d+):(\d+)$/);
  if (youtubeMatch) {
    const videoId = youtubeMatch[1];
    const season = Number(youtubeMatch[2]);
    const episode = Number(youtubeMatch[3]);
    const video = FEATURED_VIDEOS.find(item =>
      item.youtubeId === videoId || (item.episodes || []).some(ep => ep.youtubeId === videoId)
    );
    if (!video) return { streams: [] };
    const selectedEpisode = (video.episodes || []).find(ep =>
      ep.youtubeId === videoId && Number(ep.season) === season && Number(ep.episode) === episode
    );
    const start = selectedEpisode && Number(selectedEpisode.startSeconds) > 0
      ? "&t=" + Math.floor(Number(selectedEpisode.startSeconds)) + "s"
      : "";
    return { streams: [{
      name: "n5b00000",
      title: "YouTube - Arabic Dub (" + video.channel + ")",
      url: "https://www.youtube.com/watch?v=" + videoId + start,
      behaviorHints: { notWebReady: false }
    }]};
  }
  const parts = decodedId.replace(/^tmdb:/i, "").split(":");
  const id = parts[0];
  let season = parts.length > 1 ? Number(parts[1]) : 0;
  let episode = parts.length > 2 ? Number(parts[2]) : 0;
  if (!/^\d+$/.test(id)) return { streams: [] };
  let sources = [];
  if (type === "movie") {
    sources = ARABIC_CATALOG[id] || [];
  } else if (type === "series" || type === "tv") {
    const show = ARABIC_CATALOG[id] || {};
    sources = show?.[season]?.[episode] || [];
  }
  return {
    streams: sources.filter(s => s && typeof s.url === "string" &&
      /^https?:\/\//i.test(s.url) &&
      ["ar", "ara", "arabic"].includes(String(s.language || s.lang || "").toLowerCase()))
      .map(s => ({
        name: "n5b00000",
        title: (s.quality || "Auto") + " - Arabic Dub",
        url: s.url,
        quality: s.quality || "Auto",
        behaviorHints: { notWebReady: false }
      }))
  };
}

const MANIFEST = {
  id: "com.balaj.mydubs.search",
  name: "n5b00000",
  version: "1.3.0",
  description: "مسلسلات كرتون وفيديوهات مدبلجة بالعربية",
  types: ["series"],
  idPrefixes: ["tmdb:", "youtube:", "egydead:", "archive:", "official:"],
  resources: ["catalog", "meta", "stream"],
  catalogs: [
    { type: "series", id: "arabic-dubs", name: "فيديوهات كرتون مدبلجة", extra: [], pageSize: 20, showInHome: true },
    { type: "series", id: "egydead-cartoons", name: "إيجي ديد - كرتون مدبلج", extra: [], pageSize: 1000, showInHome: true },
    { type: "series", id: "archive-open-cartoons", name: "Archive.org - كرتون بترخيص مفتوح", extra: [{ name: "skip" }], pageSize: 50, showInHome: true },
    { type: "series", id: "all-cartoons", name: "كل الكراتين من 2001 فما فوق", extra: [{ name: "skip" }], pageSize: 20, showInHome: true },
    { type: "series", id: "cartoon-classics", name: "كراتين مشهورة وحلقاتها", extra: [], pageSize: 50, showInHome: true },
    { type: "series", id: "cartoon-series", name: "بحث مسلسلات الكرتون", extra: [{ name: "search", isRequired: true }, { name: "skip" }], pageSize: 20, showInHome: false }
  ]
};

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean).map(decode);

    try {
      if (url.pathname === "/manifest.json") return json(MANIFEST);

      if (parts[0] === "catalog" && parts.length >= 3) {
        const type = parts[1];
        const catalogId = parts[2].replace(/\.json$/i, "");
        const extra = parts.slice(3).join("/").replace(/\.json$/i, "");
        if (type !== "series") return json({ metas: [] });
        if (catalogId === "egydead-cartoons") return json(await getEgydeadCatalog());
        if (catalogId === "archive-open-cartoons") return json(await getArchiveCatalog(Number(new URLSearchParams(extra).get("skip") || 0)));
        if (catalogId === "all-cartoons") return json(await getAllCartoons(Number(new URLSearchParams(extra).get("skip") || 0), env));
        if (catalogId === "cartoon-classics") return json(await getCuratedCartoons(env));
        if (catalogId === "arabic-dubs") {
          const query = getSearchValue(extra).toLowerCase();
          const metas = FEATURED_VIDEOS
            .filter(item => !query || item.name.toLowerCase().includes(query))
            .map(item => ({ id: item.id, type: "series", name: item.name, description: item.description }));
          return json({ metas });
        }
        if (catalogId === "cartoon-series") {
          return json(await searchCatalog("series", getSearchValue(extra), Number(new URLSearchParams(extra).get("skip") || 0), env));
        }
        return json({ metas: [] });
      }

      if (parts[0] === "meta" && parts.length >= 3) {
        return json(await getMeta(parts[1], parts.slice(2).join("/").replace(/\.json$/, ""), env));
      }

      if (parts[0] === "stream" && parts.length >= 3) {
        return json(await getStreams(parts.slice(2).join("/").replace(/\.json$/, ""), parts[1]));
      }

      // Backward-compatible routes used by the earlier n5b00000 worker.
      if (parts[0] === "movie" && parts[1]) {
        return json({ status: "ok", sources: ARABIC_CATALOG[parts[1]] || [] });
      }
      if (parts[0] === "tv" && parts[1] && parts[2] && parts[3]) {
        const sources = ARABIC_CATALOG[parts[1]]?.[parts[2]]?.[parts[3]] || [];
        return json({ status: "ok", sources });
      }
      return json({ error: "Not found" }, 404);
    } catch (error) {
      return json({ error: error && error.message ? error.message : "Request failed" }, 500);
    }
  }
};
