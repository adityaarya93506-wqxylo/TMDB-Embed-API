// Vega provider "autoEmbed" -> TMDB-ID API (bridge providers/vega.js ke through)
const { getVegaProviderStreams } = require('./vega');

async function getStreams(tmdbId, mediaType = 'movie', season = null, episode = null) {
  return getVegaProviderStreams('autoEmbed', tmdbId, mediaType, season, episode);
}

module.exports = { getStreams };
