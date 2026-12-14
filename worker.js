// n5b00000 dynamic Nuvio addon
// Set TMDB_API_KEY as a Cloudflare Worker secret before deploying.

const ARABIC_CATALOG = {};

const FEATURED_VIDEOS = [
  { id: "youtube:0RQL9Mr_9Us", name: "وقت المغامرة", description: "حلقتان مدبلجتان بالعربية من قناة كرتون نتورك العربية.", youtubeId: "0RQL9Mr_9Us", channel: "Cartoon Network MENA" },
  { id: "youtube:NXnL8BNeO1o", name: "بن 10", description: "10 حلقات كاملة مدبلجة بالعربية من قناة كرتون نتورك العربية.", youtubeId: "NXnL8BNeO1o", channel: "Cartoon Network MENA" },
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
  const youtubeMatch = decodedId.match(/^youtube:([A-Za-z0-9_-]+):(\\d+):(\\d+)$/);
  if (youtubeMatch) {
    const videoId = youtubeMatch[1];
    const video = FEATURED_VIDEOS.find(item =>
      item.youtubeId === videoId || (item.episodes || []).some(ep => ep.youtubeId === videoId)
    );
    if (!video) return { streams: [] };
    return { streams: [{
      name: "n5b00000",
      title: "YouTube - Arabic Dub (" + video.channel + ")",
      url: "https://www.youtube.com/watch?v=" + videoId,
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
  version: "1.2.0",
  description: "مسلسلات كرتون وفيديوهات مدبلجة بالعربية",
  types: ["series"],
  idPrefixes: ["tmdb:", "youtube:"],
  resources: ["catalog", "meta", "stream"],
  catalogs: [
    { type: "series", id: "arabic-dubs", name: "فيديوهات كرتون مدبلجة", extra: [], pageSize: 20, showInHome: true },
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
