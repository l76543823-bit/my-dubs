async function getStreams(tmdbId, mediaType, season, episode) {
    const links = {
        "8587": [
            {
                name: "مدبلج عربي",
                title: "جودة 1080p - مباشر",
                url: "https://example.com"
            }
        ]
    };

    return links[tmdbId] || [];
}

module.exports = { getStreams };
