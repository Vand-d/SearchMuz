(function () {
  'use strict';

  window.SearchMuz = window.SearchMuz || {};

  const SAVE_STATUS_TIMEOUT_MS = 1800;

  const profileForm = document.getElementById('profileForm');
  const userNameInput = document.getElementById('userNameInput');
  const saveStatus = document.getElementById('saveStatus');
  const searchHistoryList = document.getElementById('searchHistoryList');
  const listenHistoryList = document.getElementById('listenHistoryList');
  const clearHistoryButton = document.getElementById('clearHistoryButton');

  const state = {
    audio: new Audio(),
    activeButton: null
  };

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatDate(timestamp) {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(timestamp));
  }

  function showSaveStatus(message) {
    saveStatus.textContent = message;

    window.setTimeout(function () {
      if (saveStatus.textContent === message) {
        saveStatus.textContent = '';
      }
    }, SAVE_STATUS_TIMEOUT_MS);
  }

  function renderEmpty(container, message) {
    container.innerHTML = '<div class="empty-state">' + escapeHtml(message) + '</div>';
  }

  function renderSearchHistory(items) {
    if (!items.length) {
      renderEmpty(searchHistoryList, 'История запросов пока пустая. Найди что-нибудь на странице поиска.');
      return;
    }

    searchHistoryList.innerHTML = items.map(function (item) {
      const query = encodeURIComponent(item.query);
      return `
        <a class="history-link" href="search.html?q=${query}">
          <strong>${escapeHtml(item.query)}</strong>
          <span>${escapeHtml(formatDate(item.timestamp))}</span>
        </a>
      `;
    }).join('');
  }

  function renderListenHistory(items) {
    if (!items.length) {
      renderEmpty(listenHistoryList, 'Здесь появятся треки, которые ты запускал через кнопку Play.');
      return;
    }

    listenHistoryList.innerHTML = items.map(function (track, index) {
      return `
        <div class="listen-item" data-index="${index}">
          <img src="${escapeHtml(track.artworkUrl100)}" alt="Обложка ${escapeHtml(track.trackName)}" loading="lazy">
          <div class="listen-content">
            <strong title="${escapeHtml(track.trackName)}">${escapeHtml(track.trackName)}</strong>
            <span>${escapeHtml(track.artistName)}</span>
            <span>${escapeHtml(formatDate(track.timestamp))}</span>
            <button class="button button-ghost repeat-button" type="button" data-preview-url="${escapeHtml(track.previewUrl)}">Play</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function stopProfileAudio() {
    state.audio.pause();
    state.audio.currentTime = 0;

    if (state.activeButton) {
      state.activeButton.textContent = 'Play';
      state.activeButton = null;
    }
  }

  async function togglePreview(button) {
    const previewUrl = button.dataset.previewUrl;

    if (!previewUrl) {
      return;
    }

    if (state.activeButton === button && !state.audio.paused) {
      state.audio.pause();
      button.textContent = 'Play';
      return;
    }

    stopProfileAudio();
    state.activeButton = button;
    state.audio.src = previewUrl;

    try {
      await state.audio.play();
      button.textContent = 'Pause';
    } catch (error) {
      button.textContent = 'Play';
    }
  }

  async function loadProfile() {
    const profile = await window.SearchMuz.db.getProfile();
    userNameInput.value = profile.userName;
  }

  async function loadHistories() {
    const searchHistory = await window.SearchMuz.db.getSearchHistory();
    const listenHistory = await window.SearchMuz.db.getListenHistory();

    renderSearchHistory(searchHistory);
    renderListenHistory(listenHistory);
  }

  function bindUiEvents() {
    profileForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      const profile = await window.SearchMuz.db.updateProfile(userNameInput.value);
      userNameInput.value = profile.userName;
      showSaveStatus('Имя сохранено');
    });

    clearHistoryButton.addEventListener('click', async function () {
      const confirmed = window.confirm('Очистить историю поисковых запросов и прослушиваний?');

      if (!confirmed) {
        return;
      }

      stopProfileAudio();
      await window.SearchMuz.db.clearSearchHistory();
      await window.SearchMuz.db.clearListenHistory();
      await loadHistories();
      showSaveStatus('История очищена');
    });

    listenHistoryList.addEventListener('click', function (event) {
      const button = event.target.closest('.repeat-button');

      if (button) {
        togglePreview(button);
      }
    });

    state.audio.addEventListener('ended', stopProfileAudio);

    window.addEventListener('beforeunload', function () {
      state.audio.pause();
    });
  }

  async function initProfilePage() {
    bindUiEvents();

    try {
      await loadProfile();
      await loadHistories();
    } catch (error) {
      renderEmpty(searchHistoryList, 'Не удалось загрузить историю из IndexedDB.');
      renderEmpty(listenHistoryList, 'Проверь, разрешено ли браузеру хранить локальные данные.');
    }
  }

  document.addEventListener('DOMContentLoaded', initProfilePage);
}());
