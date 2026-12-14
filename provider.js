const TMDB_API_KEY = "e5f3b89b20d3a56b2cc1746bd1fb3b69";
const DEFAULT_API_URL =
    "https://falling-sun-e6c0.avatarbalaj899.workers.dev";

const MIN_YEAR = 2001;
const ANIMATION_GENRE_ID = 16;

const detailsCache = new Map();

function emptyResult() {
    return { sources: [] };
}

function isValidId(id) {
    return /^\d+$/.test(String(id || "").trim());
}

function isArabicLanguage(value) {
    const language = String(value || "").trim().toLowerCase();

    return (
        language === "ar" ||
        language === "ara" ||
        language === "arabic" ||
        language.startsWith("ar-") ||
        language.includes("arabic")
    );
}

function isValidStreamUrl(value) {
    try {
        const url = new URL(value);

        return (
            (url.protocol === "https:" || url.protocol === "http:") &&
            Boolean(url.hostname)
        );
    } catch {
        return false;
    }
}

function buildApiRequestUrl(
    baseUrl,
    mediaType,
    tmdbId,
    season,
    episode
) {
    const cleanBase = String(baseUrl || DEFAULT_API_URL)
        .trim()
        .replace(/\/+$/, "");

    if (!cleanBase.startsWith("https://")) {
        throw new Error("Invalid API URL");
    }

    if (mediaType === "movie") {
        return `${cleanBase}/movie/${encodeURIComponent(tmdbId)}`;
    }

    if (
        mediaType === "tv" &&
        Number.isInteger(season) &&
        Number.isInteger(episode) &&
        season >= 1 &&
        episode >= 1
    ) {
        return (
            `${cleanBase}/tv/${encodeURIComponent(tmdbId)}` +
            `/${season}/${episode}`
        );
    }

    throw new Error("Invalid TV episode information");
}

async function fetchTmdbDetails(mediaType, tmdbId, apiKey) {
    const cacheKey = `${mediaType}:${tmdbId}`;

    if (detailsCache.has(cacheKey)) {
        return detailsCache.get(cacheKey);
    }

    const url = new URL(
        `https://api.themoviedb.org/3/${mediaType}/${encodeURIComponent(tmdbId)}`
    );

    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("language", "ar");

    const response = await fetch(url.toString());

    if (!response.ok) {
        throw new Error(`TMDB HTTP ${response.status}`);
    }

    const details = await response.json();

    detailsCache.set(cacheKey, details);

    return details;
}

function matchesGenreAndYear(details, mediaType) {
    if (!details || typeof details !== "object") {
        return false;
    }

    const genres = Array.isArray(details.genres)
        ? details.genres
        : [];

    const genreIds = genres.map(genre => Number(genre?.id));
    const hasAnimation = genreIds.includes(ANIMATION_GENRE_ID);
    const hasActionOrAdventure = mediaType === "tv"
        ? genreIds.includes(10759)
        : genreIds.includes(28) || genreIds.includes(12);
    const isNotComedyOrKids =
        !genreIds.includes(35) && !genreIds.includes(10762);

    if (!hasAnimation || !hasActionOrAdventure || !isNotComedyOrKids) {
        return false;
    }

    const date = mediaType === "tv"
        ? details.first_air_date
        : details.release_date;

    if (!date || typeof date !== "string") {
        return false;
    }

    const year = Number(date.slice(0, 4));

    return Number.isInteger(year) && year >= 2001;
}

function extractRawSources(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (Array.isArray(payload?.sources)) {
        return payload.sources;
    }

    if (Array.isArray(payload?.streams)) {
        return payload.streams;
    }

    return [];
}

function normalizeSources(rawSources) {
    const result = [];
    const seenUrls = new Set();

    for (const item of rawSources) {
        if (!item || typeof item.url !== "string") {
            continue;
        }

        const url = item.url.trim();

        if (!isValidStreamUrl(url)) {
            continue;
        }

        const language = item.language || item.lang;

        if (!isArabicLanguage(language)) {
            continue;
        }

        if (seenUrls.has(url)) {
            continue;
        }

        seenUrls.add(url);

        const headers =
            item.headers &&
            typeof item.headers === "object" &&
            !Array.isArray(item.headers)
                ? item.headers
                : {};

        const quality = String(item.quality || "Auto");

        result.push({
            name: "Arabic Animation",
            title: `${quality} - Arabic Audio`,
            url,
            quality,
            language: "ar",
            headers
        });
    }

    return result;
}

export async function getStreams(params = {}) {
    try {
        const rawContentId = String(params.id || params.tmdbId || "").trim();
        if (rawContentId.startsWith("youtube:")) {
            const apiUrl = String(params.apiUrl || params.baseUrl || DEFAULT_API_URL)
                .trim().replace(/\\/+$/, "");
            const endpoint = apiUrl + "/stream/series/" + encodeURIComponent(rawContentId);
            const response = await fetch(endpoint, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("YouTube Worker HTTP " + response.status);
            const payload = await response.json();
            const items = Array.isArray(payload?.streams) ? payload.streams : [];
            return { sources: items.filter(item => item && isValidStreamUrl(item.url)).map(item => ({
                name: item.name || "n5b00000 - Spacetoon",
                title: item.title || "Spacetoon Arabic",
                url: item.url,
                behaviorHints: item.behaviorHints || { notWebReady: false }
            })) };
        }
        if (rawContentId.startsWith("archive:")) {
            const apiUrl = String(params.apiUrl || params.baseUrl || DEFAULT_API_URL)
                .trim().replace(/\\/+$/, "");
            const endpoint = apiUrl + "/stream/series/" + encodeURIComponent(rawContentId);
            const response = await fetch(endpoint, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("Archive.org Worker HTTP " + response.status);
            const payload = await response.json();
            const items = Array.isArray(payload?.streams) ? payload.streams : [];
            return { sources: items.filter(item => item && isValidStreamUrl(item.url)).map(item => ({
                name: item.name || "Internet Archive",
                title: item.title || "Archive.org video",
                url: item.url,
                behaviorHints: item.behaviorHints || { notWebReady: false }
            })) };
        }
        if (rawContentId.startsWith("egydead:")) {
            const apiUrl = String(params.apiUrl || params.baseUrl || DEFAULT_API_URL)
                .trim().replace(/\/+$/, "");
            const endpoint = apiUrl + "/stream/series/" + encodeURIComponent(rawContentId);
            const response = await fetch(endpoint, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("EGYDead Worker HTTP " + response.status);
            const payload = await response.json();
            const items = Array.isArray(payload?.streams) ? payload.streams :
                (Array.isArray(payload?.sources) ? payload.sources : []);
            const seen = new Set();
            const sources = items.filter(item => {
                if (!item || typeof item.url !== "string" || !isValidStreamUrl(item.url)) return false;
                if (seen.has(item.url)) return false;
                seen.add(item.url);
                return true;
            }).map(item => ({
                name: item.name || "n5b00000 - EGYDead",
                title: item.title || "مشغل إيجي ديد",
                url: item.url,
                quality: item.quality || "Auto",
                headers: item.headers && typeof item.headers === "object" ? item.headers : {},
                behaviorHints: item.behaviorHints || { notWebReady: false }
            }));
            return { sources };
        }
        const rawMediaType = String(
            params.mediaType || params.type || ""
        ).toLowerCase();

        // Nuvio manifest calls TV series "series"; TMDB calls them "tv".
        const mediaType = rawMediaType === "series"
            ? "tv"
            : rawMediaType;

        // Accept numeric TMDB IDs and the "tmdb:12345" form.
        const rawId = String(
            params.tmdbId || params.id || ""
        ).trim();
        const idMatch = rawId.match(/^(?:tmdb:)?(\d+)$/i);
        const tmdbId = idMatch ? idMatch[1] : "";

        if (!["movie", "tv"].includes(mediaType)) {
            return emptyResult();
        }

        if (!isValidId(tmdbId)) {
            return emptyResult();
        }

        const tmdbKey =
            params.tmdbApiKey || TMDB_API_KEY;

        if (
            !tmdbKey ||
            tmdbKey === "PUT_YOUR_NEW_TMDB_KEY_HERE"
        ) {
            console.log("[ArabicAnimation] TMDB key missing");
            return emptyResult();
        }

        let season;
        let episode;

        if (mediaType === "tv") {
            season = Number(params.season);
            episode = Number(params.episode);

            if (
                !Number.isInteger(season) ||
                !Number.isInteger(episode) ||
                season < 1 ||
                episode < 1
            ) {
                return emptyResult();
            }
        }

        const details = await fetchTmdbDetails(
            mediaType,
            tmdbId,
            tmdbKey
        );

        if (!matchesGenreAndYear(details, mediaType)) {
            return emptyResult();
        }

        const apiUrl =
            params.apiUrl ||
            params.baseUrl ||
            DEFAULT_API_URL;

        const targetUrl = buildApiRequestUrl(
            apiUrl,
            mediaType,
            tmdbId,
            season,
            episode
        );

        const response = await fetch(targetUrl, {
            method: "GET",
            headers: {
                Accept: "application/json"
            }
        });

        if (!response.ok) {
            throw new Error(`Worker HTTP ${response.status}`);
        }

        const data = await response.json();

        if (data?.status && data.status !== "ok") {
            throw new Error(
                data.message || "Worker returned an error"
            );
        }

        const rawSources = extractRawSources(data);
        const sources = normalizeSources(rawSources);

        console.log(
            `[ArabicAnimation] Found ${sources.length} Arabic sources`
        );

        return { sources };

    } catch (error) {
        console.log(
            "[ArabicAnimation] Error:",
            error?.message || String(error)
        );

        return emptyResult();
    }
}

export default {
    getStreams
};
