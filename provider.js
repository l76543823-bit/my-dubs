async function getStreams(tmdbId, mediaType, season, episode) {
    const streams = [];
    const isMovie = mediaType === "movie";
    
    // بناء المسار الصحيح بعلامة الدولار والشرطة المائلة
    const apiTarget = isMovie 
        ? `movie/${tmdbId}` 
        : `tv/${tmdbId}/${season}/${episode}`;

    // 1. محاولة جلب رابط البث المباشر (HLS/MP4) عبر API
    try {
        const res = await fetch(`https://vercel.app{tmdbId}${isMovie ? "" : `?s=${season}&e=${episode}`}`);
        if (res.ok) {
            const data = await res.json();
            if (data && data.sources) {
                data.sources.forEach((src, index) => {
                    streams.push({
                        name: `مدبلج/عربي ${index + 1} (مباشر)`,
                        title: `جودة ${src.quality || "HD"} - غيّر الصوت من المشغل`,
                        url: src.url,
                        headers: {
                            "Referer": "https://vidsrc.cc",
                            "User-Agent": "Mozilla/5.0"
                        }
                    });
                });
            }
        }
    } catch (e) {}

    // 2. سيرفر مباشر بديل للأنيميشن والكراتين
    try {
        const res2 = await fetch(`https://autoembed.cc{isMovie ? "movie" : "tv"}&id=${tmdbId}${isMovie ? "" : `&season=${season}&episode=${episode}`}`);
        if (res2.ok) {
            const data2 = await res2.json();
            if (data2 && data2.url) {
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
