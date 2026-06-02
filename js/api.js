(function () {
  'use strict';

  window.SearchMuz = window.SearchMuz || {};

  const API_URL = 'https://itunes.apple.com/search';
  const RESULT_LIMIT = 25;
  const MEDIA_TYPE = 'music';
  const REQUEST_TIMEOUT_MS = 12000;

  function normalizeTrack(track) {
    return {
      trackId: track.trackId,
      trackName: track.trackName || 'Без названия',
      artistName: track.artistName || 'Неизвестный исполнитель',
      albumName: track.collectionName || 'Неизвестный альбом',
      artworkUrl100: track.artworkUrl100 || '',
      previewUrl: track.previewUrl || ''
    };
  }

  function buildSearchUrl(query) {
    const params = new URLSearchParams({
      term: query,
      limit: String(RESULT_LIMIT),
      media: MEDIA_TYPE
    });

    return API_URL + '?' + params.toString();
  }

  async function searchTracks(query) {
    const normalizedQuery = String(query || '').trim();

    if (!normalizedQuery) {
      return [];
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(function () {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(buildSearchUrl(normalizedQuery), {
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error('Сервер iTunes вернул ошибку: ' + response.status);
      }

      const data = await response.json();
      const results = Array.isArray(data.results) ? data.results : [];

      return results
        .filter(function (track) { return track.kind === 'song' && track.previewUrl; })
        .map(normalizeTrack);
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error('Запрос занял слишком много времени. Попробуй ещё раз.');
      }

      throw new Error('Не удалось загрузить музыку. Проверь интернет и повтори запрос.');
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  window.SearchMuz.api = {
    searchTracks: searchTracks
  };
}());
