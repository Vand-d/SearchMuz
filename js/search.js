(function () {
  'use strict';

  window.SearchMuz = window.SearchMuz || {};

  const RANDOM_QUERIES = [
    'pop', 'rock', 'jazz', 'lofi', 'metal', 'synthwave', 'hip hop', 'classical',
    'ambient', 'electronic', 'indie', 'soundtrack', 'funk', 'blues', 'k-pop'
  ];
  const LOADER_DELAY_MS = 250;

  const state = {
    audio: new Audio(),
    currentTrackId: null,
    currentButton: null,
    currentProgressBar: null,
    lastProgressValue: 0
  };

  const searchForm = document.getElementById('searchForm');
  const searchInput = document.getElementById('searchInput');
  const randomQueryButton = document.getElementById('randomQueryButton');
  const resultsGrid = document.getElementById('resultsGrid');
  const statusBox = document.getElementById('statusBox');
  const loader = document.getElementById('loader');
  const currentTrack = document.getElementById('currentTrack');
  const globalProgressBar = document.getElementById('globalProgressBar');

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function setStatus(message, type) {
    statusBox.textContent = message || '';
    statusBox.classList.toggle('hidden', !message);
    statusBox.classList.toggle('error', type === 'error');
  }

  function setLoading(isLoading) {
    loader.classList.toggle('hidden', !isLoading);
  }

  function formatTrackDescription(track) {
    return track.artistName + ' • ' + track.albumName;
  }

  function renderEmptyResults(message) {
    resultsGrid.innerHTML = '<div class="status-box">' + escapeHtml(message) + '</div>';
  }

  function renderResults(tracks) {
    if (!tracks.length) {
      renderEmptyResults('Ничего не найдено. Попробуй другой запрос или нажми «Случайный запрос».');
      return;
    }

    resultsGrid.innerHTML = tracks.map(function (track) {
      const safeTrackId = String(track.trackId);
      return `
        <article class="track-card" data-track-id="${escapeHtml(safeTrackId)}">
          <img class="track-cover" src="${escapeHtml(track.artworkUrl100)}" alt="Обложка ${escapeHtml(track.trackName)}" loading="lazy">
          <div class="track-info">
            <h2 class="track-title" title="${escapeHtml(track.trackName)}">${escapeHtml(track.trackName)}</h2>
            <p class="track-meta">${escapeHtml(track.artistName)}</p>
            <p class="track-meta">${escapeHtml(track.albumName)}</p>
            <div class="track-actions">
              <button class="button button-ghost play-button" type="button" data-track-id="${escapeHtml(safeTrackId)}">Play</button>
              <div class="track-progress" aria-label="Прогресс трека">
                <span data-progress-id="${escapeHtml(safeTrackId)}"></span>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function resetCurrentButton() {
    if (state.currentButton) {
      state.currentButton.textContent = 'Play';
      state.currentButton.setAttribute('aria-label', 'Воспроизвести трек');
    }
  }

  function resetProgressBars() {
    globalProgressBar.style.width = '0%';

    if (state.currentProgressBar) {
      state.currentProgressBar.style.width = '0%';
    }
  }

  function stopCurrentAudio() {
    state.audio.pause();
    state.audio.currentTime = 0;
    resetCurrentButton();
    resetProgressBars();
    state.currentTrackId = null;
    state.currentButton = null;
    state.currentProgressBar = null;
  }

  function updateCurrentTrack(track) {
    currentTrack.innerHTML = `
      <img src="${escapeHtml(track.artworkUrl100)}" alt="Обложка ${escapeHtml(track.trackName)}">
      <div>
        <strong>${escapeHtml(track.trackName)}</strong>
        <span>${escapeHtml(formatTrackDescription(track))}</span>
      </div>
    `;
  }

  function updateProgress() {
    const duration = state.audio.duration || 0;
    const currentTime = state.audio.currentTime || 0;
    const progress = duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0;

    state.lastProgressValue = progress;
    globalProgressBar.style.width = progress + '%';

    if (state.currentProgressBar) {
      state.currentProgressBar.style.width = progress + '%';
    }
  }

  function bindAudioEvents() {
    state.audio.addEventListener('timeupdate', updateProgress);

    state.audio.addEventListener('ended', function () {
      resetCurrentButton();
      resetProgressBars();
      state.currentTrackId = null;
    });

    window.addEventListener('beforeunload', function () {
      state.audio.pause();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        state.audio.pause();
        resetCurrentButton();
      }
    });
  }

  async function playTrack(track, button) {
    const isSameTrack = state.currentTrackId === track.trackId;

    if (isSameTrack && !state.audio.paused) {
      state.audio.pause();
      button.textContent = 'Play';
      return;
    }

    if (isSameTrack && state.audio.paused) {
      await state.audio.play();
      button.textContent = 'Pause';
      return;
    }

    stopCurrentAudio();
    state.currentTrackId = track.trackId;
    state.currentButton = button;
    state.currentProgressBar = document.querySelector('[data-progress-id="' + CSS.escape(String(track.trackId)) + '"]');
    state.audio.src = track.previewUrl;
    updateCurrentTrack(track);

    try {
      await state.audio.play();
      button.textContent = 'Pause';
      await window.SearchMuz.db.addListenedTrack(track);
    } catch (error) {
      setStatus('Браузер не разрешил воспроизведение или превью недоступно.', 'error');
      stopCurrentAudio();
    }
  }

  function bindResultsEvents(tracks) {
    resultsGrid.addEventListener('click', async function (event) {
      const button = event.target.closest('.play-button');

      if (!button) {
        return;
      }

      const trackId = Number(button.dataset.trackId);
      const track = tracks.find(function (item) { return item.trackId === trackId; });

      if (track) {
        await playTrack(track, button);
      }
    });
  }

  async function performSearch(query) {
    const normalizedQuery = String(query || '').trim();

    if (!normalizedQuery) {
      setStatus('Введите название трека, исполнителя, альбома или жанр.', 'error');
      return;
    }

    stopCurrentAudio();
    setStatus('', '');
    resultsGrid.innerHTML = '';
    setLoading(true);

    await new Promise(function (resolve) {
      window.setTimeout(resolve, LOADER_DELAY_MS);
    });

    try {
      await window.SearchMuz.db.addSearchQuery(normalizedQuery);
      const tracks = await window.SearchMuz.api.searchTracks(normalizedQuery);

      setLoading(false);
      renderResults(tracks);
      bindResultsEvents(tracks);

      if (!tracks.length) {
        setStatus('Пустой результат по запросу: ' + normalizedQuery, '');
      }
    } catch (error) {
      setLoading(false);
      renderEmptyResults('Результаты не загружены.');
      setStatus(error.message, 'error');
    }
  }

  function getQueryFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') || '';
  }

  function bindUiEvents() {
    searchForm.addEventListener('submit', function (event) {
      event.preventDefault();
      performSearch(searchInput.value);
    });

    randomQueryButton.addEventListener('click', function () {
      const randomIndex = Math.floor(Math.random() * RANDOM_QUERIES.length);
      const query = RANDOM_QUERIES[randomIndex];
      searchInput.value = query;
      performSearch(query);
    });
  }

  function initSearchPage() {
    bindAudioEvents();
    bindUiEvents();

    const initialQuery = getQueryFromUrl();
    if (initialQuery) {
      searchInput.value = initialQuery;
      performSearch(initialQuery);
    } else {
      renderEmptyResults('Здесь появятся найденные треки. Начни с запроса или выбери случайный жанр.');
    }
  }

  document.addEventListener('DOMContentLoaded', initSearchPage);
}());
