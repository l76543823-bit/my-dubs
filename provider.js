async function getStreams(tmdbId, mediaType, season, episode) {
    const streams = [];
    
    const moviePath = `movie/${tmdbId}`;
    const tvPath = `tv/${tmdbId}/${season}/${episode}`;
    const target = mediaType === "movie" ? moviePath : tvPath;

    streams.push({
        name: "مدبلج/عربي 1 (VidSrc)",
        title: "كرتون حديث 2000+ | غيّر الصوت إلى Arabic من المشغل",
        url: `https://vidsrc.cc{target}`,
        behaviorHints: {
            notWebReady: false
        }
    });

    streams.push({
        name: "مدبلج/عربي 2 (VidLink)",
        title: "بث مباشر سريع - يدعم الصوت المزدوج",
        url: `https://vidlink.pro{target}`,
        behaviorHints: {
            notWebReady: false
        }
    });

    streams.push({
        name: "مدبلج/عربي 3 (AutoEmbed)",
        title: "سيرفر شامل 2000+ - جودة عالية",
        url: `https://autoembed.cc{target}`,
        behaviorHints: {
            notWebReady: false
        }
    });

    return streams;
}

module.exports = { getStreams };
