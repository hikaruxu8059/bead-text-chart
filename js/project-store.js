/* Local recovery only: structured cloning preserves Blob, Map and typed arrays. */
(function (global) {
  'use strict';
  var database;
  function open() {
    if (database) return database;
    database = new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error('本机存储不可用')); return; }
      var request = global.indexedDB.open('beadchart.projects.v1', 1);
      request.onupgradeneeded = function () { request.result.createObjectStore('drafts'); };
      request.onsuccess = function () {
        var db = request.result;
        db.onversionchange = function () { db.close(); database = null; };
        resolve(db);
      };
      request.onerror = function () { database = null; reject(request.error); };
      request.onblocked = function () { database = null; reject(new Error('请关闭其他旧版页面后重试')); };
    });
    return database;
  }
  function transaction(db, mode, value) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction('drafts', mode), store = tx.objectStore('drafts');
      var request = mode === 'readonly' ? store.get('latest') : store.put(value, 'latest');
      tx.oncomplete = function () { resolve(mode === 'readonly' ? request.result : undefined); };
      tx.onabort = tx.onerror = function () { reject(tx.error || request.error || new Error('存档失败')); };
    });
  }
  global.ProjectStore = { open: open, read: function (db) { return transaction(db, 'readonly'); },
    write: function (db, value) { return transaction(db, 'readwrite', value); } };
})(window);
