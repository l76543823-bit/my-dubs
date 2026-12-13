const TMDB_API_KEY = "8d6d91941230817f7807d643736e8a49";

async function checkIsModernCartoon(tmdbId, isMovie) {
    try {
        const type = isMovie ? "movie" : "tv";
        const res = await fetch(`https://api.themoviedb.org/3/${type}/${tmdbId}?api_key=${TMDB_API_KEY}`);
        if (!res.ok) return { allowed: true, year: "" };

        const data = await res.json();
        const dateStr = isMovie ? data.release_date : data.first_air_date;
        const year = dateStr ? parseInt(dateStr.split("-")[0], 10) : 0;

        // التحقق إن السنة 2000 أو فوق
        if (year && year < 2000) {
            return { allowed: false, year };
        }

        // التحقق إن التصنيف كرتون / أنيميشن (ID 16 في TMDB)
        const genres = Array.isArray(data.genres) ? data.genres.map(g => g.id) : [];
        if (genres.length > 0 && !genres.includes(16)) {
            return { allowed: false, year };
        }

        return { allowed: true, year, title: data.name || data.title || "" };
    } catch (e) {
        return { allowed: true, year: "" };
    }
}

async function getStreams(tmdbId, mediaType, season, episode) {
    const streams = [];
    const isMovie = mediaType === "movie";

    // 1. فحص: هل هو كرتون ومن إنتاج 2000 فما فوق؟
    const check = await checkIsModernCartoon(tmdbId, isMovie);
    if (!check.allowed) {
        return streams;
    }

    const yearTag = check.year ? `(${check.year}) ` : "";
    const endpoint = isMovie
        ? `movie/${tmdbId}`
        : `tv/${tmdbId}/${season}/${episode}`;

    // 2. محاولة جلب روابط بث مباشر تدعم تعدد اللغات / الدبلجة
    const sources = [
        {
            name: "سيرفر الكراتين 1 (مباشر)",
            api: `https://vidsrc-api.vercel.app/api/source/${endpoint}`,
            referer: "https://vidsrc.cc/"
        },
        {
            name: "سيرفر الكراتين 2 (بديل)",
            api: `https://autoembed-api.vercel.app/api/${endpoint}`,
            referer: "https://autoembed.cc/"
        }
    ];

    for (const src of sources) {
        try {
            const res = await fetch(src.api);
            if (!res.ok) continue;

            const data = await res.json();
            const list = data?.sources || (data?.url ? [{ url: data.url, quality: "HD" }] : []);

            for (const item of list) {
                if (item?.url && (item.url.includes(".m3u8") || item.url.includes(".mp4") || item.url.startsWith("http"))) {
                    streams.push({
                        name: src.name,
                        title: `${yearTag}${item.quality || "HD"} - اختر الصوت العربي من إعدادات المشغل`,
                        url: item.url,
                        headers: {
                            "Referer": src.referer,
                            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                        }
                    });
                }
            }
        } catch (e) {}
    }

    return streams;
}

module.exports = { getStreams };
