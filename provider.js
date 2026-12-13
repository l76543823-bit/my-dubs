async function getStreams(tmdbId, mediaType, season, episode, extra = {}) {
    const streams = [];
    const isMovie = mediaType === "movie";

    // التحقق من السنة إذا كانت متوفرة (فقط الأعمال من 2000 فما فوق)
    const year = Number(extra?.year || extra?.releaseYear || 0);
    if (year && year < 2000) {
        return streams;
    }

    const endpoint = isMovie
        ? `movie/${tmdbId}`
        : `tv/${tmdbId}/${season}/${episode}`;

    // 1. مصدر مخصص (ضع هنا رابط الـ API أو السيرفر الخاص بك إذا كان متوفراً)
    try {
        const customApiUrl = `https://YOUR-API-LINK.vercel.app/${endpoint}`;
        if (!customApiUrl.includes("YOUR-API-LINK")) {
            const res = await fetch(customApiUrl);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data?.sources)) {
                    data.sources.forEach((src, index) => {
                        if (src?.url) {
                            streams.push({
                                name: `كرتون مدبلج عربي ${index + 1}`,
                                title: `${year ? `(${year}) ` : ""}جودة ${src.quality || "HD"} - صوت عربي`,
                                url: src.url,
                                headers: {
                                    "Referer": "https://vidsrc.cc/",
                                    "User-Agent": "Mozilla/5.0"
                                }
                            });
                        }
                    });
                }
            }
        }
    } catch (e) {}

    // 2. مسار مرتب بدون لصق {target} في اسم النطاق
    try {
        const altUrl = isMovie
            ? `https://vidlink.pro/movie/${tmdbId}`
            : `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}`;

        streams.push({
            name: "كرتون عربي (مصدر بديل)",
            title: `${year ? `(${year}) ` : ""}تحقق من توفر الصوت العربي من المشغل`,
            url: altUrl,
            headers: {
                "Referer": "https://vidlink.pro/",
                "User-Agent": "Mozilla/5.0"
            }
        });
    } catch (e) {}

    return streams;
}

module.exports = { getStreams };
