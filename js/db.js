(function () {
  'use strict';

  window.SearchMuz = window.SearchMuz || {};

  const DB_NAME = 'SearchMuzDB';
  const DB_VERSION = 1;
  const PROFILE_STORE = 'profile';
  const SEARCH_HISTORY_STORE = 'searchHistory';
  const LISTEN_HISTORY_STORE = 'listenHistory';
  const PROFILE_KEY = 'userName';
  const DEFAULT_USER_NAME = 'Гость';
  const HISTORY_LIMIT = 80;

  let dbPromise = null;

  // Открытие базы и создание хранилищ при первом запуске.
  function openDatabase() {
    if (dbPromise) {
      return dbPromise;
    }

    dbPromise = new Promise(function (resolve, reject) {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = function (event) {
        const db = event.target.result;

        if (!db.objectStoreNames.contains(PROFILE_STORE)) {
          db.createObjectStore(PROFILE_STORE, { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains(SEARCH_HISTORY_STORE)) {
          db.createObjectStore(SEARCH_HISTORY_STORE, {
            keyPath: 'id',
            autoIncrement: true
          });
        }

        if (!db.objectStoreNames.contains(LISTEN_HISTORY_STORE)) {
          db.createObjectStore(LISTEN_HISTORY_STORE, {
            keyPath: 'id',
            autoIncrement: true
          });
        }
      };

      request.onsuccess = function (event) {
        resolve(event.target.result);
      };

      request.onerror = function () {
        reject(request.error || new Error('Не удалось открыть IndexedDB'));
      };
    });

    return dbPromise;
  }

  // Универсальная обёртка для операций внутри транзакции.
  async function useStore(storeName, mode, callback) {
    const db = await openDatabase();

    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const result = callback(store);

      transaction.oncomplete = function () {
        resolve(result);
      };

      transaction.onerror = function () {
        reject(transaction.error || new Error('Ошибка транзакции IndexedDB'));
      };
    });
  }

  function requestToPromise(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () {
        resolve(request.result);
      };

      request.onerror = function () {
        reject(request.error || new Error('Ошибка запроса IndexedDB'));
      };
    });
  }

  function normalizeUserName(userName) {
    const value = String(userName || '').trim();
    return value || DEFAULT_USER_NAME;
  }

  async function getAllFromStore(storeName) {
    const db = await openDatabase();

    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(storeName, 'readonly');
      const store = transaction.objectStore(storeName);
      const request = store.getAll();

      request.onsuccess = function () {
        resolve(request.result || []);
      };

      request.onerror = function () {
        reject(request.error || new Error('Не удалось прочитать историю'));
      };
    });
  }

  async function trimStore(storeName) {
    const items = await getAllFromStore(storeName);
    const extraCount = items.length - HISTORY_LIMIT;

    if (extraCount <= 0) {
      return;
    }

    const itemsToDelete = items
      .sort(function (a, b) { return a.timestamp - b.timestamp; })
      .slice(0, extraCount);

    const db = await openDatabase();
    await new Promise(function (resolve, reject) {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);

      itemsToDelete.forEach(function (item) {
        store.delete(item.id);
      });

      transaction.oncomplete = resolve;
      transaction.onerror = function () {
        reject(transaction.error || new Error('Не удалось сократить историю'));
      };
    });
  }

  async function getProfile() {
    const db = await openDatabase();

    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(PROFILE_STORE, 'readonly');
      const store = transaction.objectStore(PROFILE_STORE);
      const request = store.get(PROFILE_KEY);

      request.onsuccess = function () {
        const record = request.result;
        resolve({ userName: record ? record.userName : DEFAULT_USER_NAME });
      };

      request.onerror = function () {
        reject(request.error || new Error('Не удалось прочитать профиль'));
      };
    });
  }

  async function updateProfile(userName) {
    const normalizedName = normalizeUserName(userName);

    await useStore(PROFILE_STORE, 'readwrite', function (store) {
      return store.put({ key: PROFILE_KEY, userName: normalizedName });
    });

    return { userName: normalizedName };
  }

  async function addSearchQuery(query) {
    const normalizedQuery = String(query || '').trim();

    if (!normalizedQuery) {
      return null;
    }

    await useStore(SEARCH_HISTORY_STORE, 'readwrite', function (store) {
      return store.add({
        query: normalizedQuery,
        timestamp: Date.now()
      });
    });

    await trimStore(SEARCH_HISTORY_STORE);
    return normalizedQuery;
  }

  async function getSearchHistory() {
    const items = await getAllFromStore(SEARCH_HISTORY_STORE);
    return items.sort(function (a, b) { return b.timestamp - a.timestamp; });
  }

  async function addListenedTrack(track) {
    if (!track || !track.previewUrl) {
      return null;
    }

    const listenedTrack = {
      trackId: track.trackId,
      trackName: track.trackName,
      artistName: track.artistName,
      artworkUrl100: track.artworkUrl100,
      previewUrl: track.previewUrl,
      timestamp: Date.now()
    };

    await useStore(LISTEN_HISTORY_STORE, 'readwrite', function (store) {
      return store.add(listenedTrack);
    });

    await trimStore(LISTEN_HISTORY_STORE);
    return listenedTrack;
  }

  async function getListenHistory() {
    const items = await getAllFromStore(LISTEN_HISTORY_STORE);
    return items.sort(function (a, b) { return b.timestamp - a.timestamp; });
  }

  async function clearStore(storeName) {
    await useStore(storeName, 'readwrite', function (store) {
      return store.clear();
    });
  }

  function clearSearchHistory() {
    return clearStore(SEARCH_HISTORY_STORE);
  }

  function clearListenHistory() {
    return clearStore(LISTEN_HISTORY_STORE);
  }

  window.SearchMuz.db = {
    getProfile: getProfile,
    updateProfile: updateProfile,
    addSearchQuery: addSearchQuery,
    getSearchHistory: getSearchHistory,
    addListenedTrack: addListenedTrack,
    getListenHistory: getListenHistory,
    clearSearchHistory: clearSearchHistory,
    clearListenHistory: clearListenHistory
  };
}());
