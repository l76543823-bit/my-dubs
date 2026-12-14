// Nuvio plugin provider - n5b00000
var PROVIDER_NAME = "n5b00000";
var API_BASE = "https://falling-sun-e6c0.avatarbalaj899.workers.dev";
var TMDB_API_KEY = "e5f3b89b20d3a56b2cc1746bd1fb3b69";

function isEligibleAnimation(id, type) {
  var url = "https://api.themoviedb.org/3/" + type + "/" +
    encodeURIComponent(id) + "?api_key=" + encodeURIComponent(TMDB_API_KEY);
  return fetch(url, { headers: { Accept: "application/json" } })
    .then(function(response) {
      if (!response.ok) throw new Error("TMDB HTTP " + response.status);
      return response.json();
    })
    .then(function(details) {
      var date = type === "tv" ? details.first_air_date : details.release_date;
      var year = Number(String(date || "").slice(0, 4));
      var genres = Array.isArray(details.genres) ? details.genres : [];
      var ids = genres.map(function(g) { return Number(g.id); });
      var isAnimation = ids.indexOf(16) !== -1;
      var isActionAdventure = type === "movie"
        ? (ids.indexOf(28) !== -1 || ids.indexOf(12) !== -1)
        : ids.indexOf(10759) !== -1;
      var isNotComedyOrKids = ids.indexOf(35) === -1 &&
        ids.indexOf(10762) === -1;
      return year >= 2003 && isAnimation &&
        isActionAdventure && isNotComedyOrKids;
    });
}

function getStreams(tmdbId, mediaType, season, episode) {
  return new Promise(function(resolve) {
    try {
      var rawId = String(tmdbId || "");
      var parts = rawId.split(":");
      if (rawId.indexOf("youtube:") === 0) {
        fetch(API_BASE + "/stream/series/" + encodeURIComponent(rawId), {
          headers: { Accept: "application/json" }
        }).then(function(response) {
          if (!response.ok) throw new Error("YouTube Worker HTTP " + response.status);
          return response.json();
        }).then(function(data) {
          var items = Array.isArray(data.streams) ? data.streams : [];
          resolve(items.filter(function(item) {
            return item && typeof item.url === "string" && /^https?:\\/\\//i.test(item.url);
          }).map(function(item) {
            return {
              name: item.name || PROVIDER_NAME,
              title: item.title || "Spacetoon Arabic",
              url: item.url,
              behaviorHints: item.behaviorHints || { notWebReady: false }
            };
          }));
        }).catch(function(error) {
          console.log("[n5b00000] " + (error && error.message ? error.message : String(error)));
          resolve([]);
        });
        return;
      }
      if (rawId.indexOf("archive:") === 0) {
        fetch(API_BASE + "/stream/series/" + encodeURIComponent(rawId), {
          headers: { Accept: "application/json" }
        }).then(function(response) {
          if (!response.ok) throw new Error("Archive.org Worker HTTP " + response.status);
          return response.json();
        }).then(function(data) {
          var items = Array.isArray(data.streams) ? data.streams : [];
          resolve(items.filter(function(item) {
            return item && typeof item.url === "string" && /^https?:\\/\\//i.test(item.url);
          }).map(function(item) {
            return {
              name: item.name || "Internet Archive",
              title: item.title || "Archive.org video",
              url: item.url,
              behaviorHints: item.behaviorHints || { notWebReady: false }
            };
          }));
        }).catch(function(error) {
          console.log("[n5b00000] " + (error && error.message ? error.message : String(error)));
          resolve([]);
        });
        return;
      }
      if (rawId.indexOf("egydead:") === 0) {
        fetch(API_BASE + "/stream/series/" + encodeURIComponent(rawId), {
          headers: { Accept: "application/json" }
        }).then(function(response) {
          if (!response.ok) throw new Error("EGYDead Worker HTTP " + response.status);
          return response.json();
        }).then(function(data) {
          var items = Array.isArray(data.streams) ? data.streams :
            (Array.isArray(data.sources) ? data.sources : []);
          resolve(items.filter(function(item) {
            return item && typeof item.url === "string" && /^https?:\/\//i.test(item.url);
          }).map(function(item) {
            return {
              name: item.name || PROVIDER_NAME,
              title: item.title || "EGYDead",
              url: item.url,
              headers: item.headers && typeof item.headers === "object" ? item.headers : {},
              behaviorHints: item.behaviorHints || { notWebReady: false }
            };
          }));
        }).catch(function(error) {
          console.log("[n5b00000] " + (error && error.message ? error.message : String(error)));
          resolve([]);
        });
        return;
      }
      var id = parts[0].replace(/^tmdb/i, "");
      if (parts.length >= 3) {
        season = Number(parts[1]) || season;
        episode = Number(parts[2]) || episode;
        mediaType = "tv";
      }
      if (!/^\d+$/.test(id)) return resolve([]);
      var type = String(mediaType || "").toLowerCase();
      if (type === "series") type = "tv";
      if (type !== "movie" && type !== "tv") return resolve([]);

      isEligibleAnimation(id, type).then(function(eligible) {
        if (!eligible) return resolve([]);
        var endpoint;
        if (type === "movie") {
          endpoint = API_BASE + "/movie/" + encodeURIComponent(id);
        } else {
          season = Number(season);
          episode = Number(episode);
          if (!(season >= 1 && episode >= 1)) return resolve([]);
          endpoint = API_BASE + "/tv/" + encodeURIComponent(id) + "/" +
            season + "/" + episode;
        }

        fetch(endpoint, { headers: { Accept: "application/json" } })
          .then(function(response) {
            if (!response.ok) throw new Error("Worker HTTP " + response.status);
            return response.json();
          })
          .then(function(data) {
            var items = Array.isArray(data) ? data :
              (Array.isArray(data.sources) ? data.sources : []);
            var seen = [];
            var streams = [];
            items.forEach(function(item) {
              if (!item || typeof item.url !== "string") return;
              var url = item.url.trim();
              if (!/^https?:\/\//i.test(url) || seen.indexOf(url) !== -1) return;
              var lang = String(item.language || item.lang || "").toLowerCase();
              if (!(lang === "ar" || lang === "ara" || lang === "arabic" ||
                    lang.indexOf("ar-") === 0)) return;
              seen.push(url);
              streams.push({
                name: PROVIDER_NAME,
                title: String(item.quality || "Auto") + " - Arabic Dub",
                url: url,
                quality: String(item.quality || "Auto"),
                headers: item.headers && typeof item.headers === "object" ?
                  item.headers : {}
              });
            });
            resolve(streams);
          })
          .catch(function(error) {
            console.log("[n5b00000] " + (error && error.message ?
              error.message : String(error)));
            resolve([]);
          });
      }).catch(function(error) {
        console.log("[n5b00000] " + (error && error.message ?
          error.message : String(error)));
        resolve([]);
      });
    } catch (error) {
      console.log("[n5b00000] " + String(error));
      resolve([]);
    }
  });
}

if (typeof globalThis !== "undefined") globalThis.getStreams = getStreams;
if (typeof module !== "undefined") module.exports = { getStreams: getStreams };
