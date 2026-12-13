async function getStreams(tmdbId, mediaType, season, episode) {
    const streams = [];
    const isMovie = mediaType === "movie";

    // تحديد المسار حسب فيلم أو مسلسل
    const endpoint = isMovie
        ? `movie/${tmdbId}`
        : `tv/${tmdbId}/${season}/${episode}`;

    // 1. محاولة جلب رابط البث عبر مصدر أول (تأكد من وضع رابط API أو خدمة شغالة فعلاً)
    try {
        const apiUrl = `https://example-api.vercel.app/${endpoint}`;
        const res = await fetch(apiUrl);
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.sources)) {
                data.sources.forEach((src, index) => {
                    if (src?.url) {
                        streams.push({
                            name: `مدبلج/عربي ${index + 1} (مباشر)`,
                            title: `جودة ${src.quality || "HD"} - غيّر الصوت من المشغل`,
                            url: src.url,
                            headers: {
                                "Referer": "https://vidsrc.cc",
                                "User-Agent": "Mozilla/5.0"
                            }
                        });
                    }
                });
            }
        }
    } catch (e) {}

    // 2. محاولة جلب رابط من autoembed بصيغة مسار صحيحة
    try {
        const embedUrl = isMovie
            ? `https://autoembed.cc/embed/movie/${tmdbId}`
            : `https://autoembed.cc/embed/tv/${tmdbId}/${season}/${episode}`;

        const res2 = await fetch(embedUrl);
        if (res2.ok) {
            const data2 = await res2.json();
            if (data2?.url) {
                streams.push({
                    name: "مدبلج/عربي (سريع)",
                    title: "بث مباشر سريع - متعدد الصوت",
                    url: data2.url
                });
            }
        }
    } catch (e) {}

    return streams;
}

module.exports = { getStreams };
