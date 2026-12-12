/* Kalkulator CPL – lapisan penyimpanan.
 * Aplikasi tetap memanggil getItem/setItem secara sinkron seperti localStorage.
 * Isinya dibaca dari IndexedDB ke memori sekali saat dibuka, lalu setiap perubahan
 * ditulis ke IndexedDB di latar belakang. Bila IndexedDB tidak tersedia, kembali ke localStorage.
 */
(function () {
  'use strict';
  var DB_NAME = 'kalkulator-cpl', OS = 'kv', PREFIX = 'kalkcpl';
  var mem = new Map(), pending = new Map(), db = null, timer = null, listeners = [];
  var S = {
    mode: 'memory',          // 'idb' | 'localStorage' | 'memory'
    migrated: false,
    lastError: null,
    getItem: function (k) { k = String(k); return mem.has(k) ? mem.get(k) : null; },
    setItem: function (k, v) {
      k = String(k); v = String(v);
      if (S.mode === 'localStorage') { localStorage.setItem(k, v); mem.set(k, v); emit(k); return; } // melempar galat "penuh" seperti semula
      mem.set(k, v); pending.set(k, v); schedule(); emit(k);
    },
    removeItem: function (k) {
      k = String(k); mem.delete(k);
      if (S.mode === 'localStorage') { localStorage.removeItem(k); return; }
      pending.set(k, undefined); schedule();
    },
    key: function (i) { return Array.from(mem.keys())[i] ?? null; },
    get length() { return mem.size; },
    onChange: function (fn) { listeners.push(fn); },
    flush: flush,
    ready: null
  };
  function emit(k) { for (var i = 0; i < listeners.length; i++) { try { listeners[i](k); } catch (e) {} } }
  function schedule() { if (!timer) timer = setTimeout(flush, 120); }

  function flush() {
    clearTimeout(timer); timer = null;
    if (S.mode !== 'idb' || !db || !pending.size) return Promise.resolve();
    var batch = new Map(pending); pending.clear();
    return new Promise(function (ok) {
      var tx;
      try { tx = db.transaction(OS, 'readwrite'); } catch (e) { fail(e, batch); return ok(); }
      var os = tx.objectStore(OS);
      batch.forEach(function (v, k) { v === undefined ? os.delete(k) : os.put(v, k); });
      tx.oncomplete = function () { S.lastError = null; ok(); };
      tx.onerror = tx.onabort = function () { fail(tx.error, batch); ok(); };
    });
  }
  function fail(err, batch) {
    // kembalikan ke antrean agar dicoba lagi pada perubahan berikutnya
    batch.forEach(function (v, k) { if (!pending.has(k)) pending.set(k, v); });
    S.lastError = err;
    var full = err && /quota/i.test(err.name + ' ' + err.message);
    var msg = full ? 'Penyimpanan perangkat penuh – cadangkan ke file, lalu hapus mata kuliah yang tidak dipakai'
                   : 'Data gagal disimpan ke perangkat – cadangkan ke file sekarang';
    try { var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('on'); setTimeout(function () { t.classList.remove('on'); }, 4000); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('kstore-error', { detail: { message: msg, error: err } })); } catch (e) {}
  }

  function openDB() {
    return new Promise(function (ok, no) {
      var r, done = false;
      var to = setTimeout(function () { if (!done) { done = true; no(new Error('IndexedDB tidak merespons')); } }, 4000);
      try { r = indexedDB.open(DB_NAME, 1); } catch (e) { clearTimeout(to); return no(e); }
      r.onupgradeneeded = function () { r.result.createObjectStore(OS); };
      r.onsuccess = function () { if (done) { try { r.result.close(); } catch (e) {} return; } done = true; clearTimeout(to); ok(r.result); };
      r.onerror = function () { if (!done) { done = true; clearTimeout(to); no(r.error); } };
    });
  }
  function readAll(d) {
    return new Promise(function (ok, no) {
      var tx = d.transaction(OS, 'readonly'), os = tx.objectStore(OS), out = new Map();
      var c = os.openCursor();
      c.onsuccess = function () { var cur = c.result; if (cur) { out.set(String(cur.key), cur.value); cur.continue(); } };
      tx.oncomplete = function () { ok(out); };
      tx.onerror = function () { no(tx.error); };
    });
  }
  function lsKeys() {
    var ks = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(PREFIX) === 0) ks.push(k); } } catch (e) {}
    return ks;
  }

  S.ready = (async function () {
    try {
      if (!('indexedDB' in window) || !indexedDB) throw new Error('tidak ada IndexedDB');
      db = await openDB();
      var all = await readAll(db);
      S.mode = 'idb';
      all.forEach(function (v, k) { mem.set(k, v); });
      // Pindahkan data lama dari localStorage (alamat yang sama) satu kali. Salinan lama tidak dihapus.
      var hasData = mem.has('kalkcpl') || mem.has('kalkcpl_lib');
      if (!hasData) {
        var ks = lsKeys();
        if (ks.length) {
          ks.forEach(function (k) { var v = localStorage.getItem(k); if (v != null) { mem.set(k, v); pending.set(k, v); } });
          var meta = {}; try { meta = JSON.parse(mem.get('kalkcpl_meta') || '{}') || {}; } catch (e) {}
          meta.migratedFromLocalStorage = new Date().toISOString();
          mem.set('kalkcpl_meta', JSON.stringify(meta)); pending.set('kalkcpl_meta', mem.get('kalkcpl_meta'));
          S.migrated = true;
          await flush();
        }
      }
    } catch (e) {
      S.lastError = e;
      try {
        lsKeys().forEach(function (k) { mem.set(k, localStorage.getItem(k)); });
        localStorage.setItem('kalkcpl__probe', '1'); localStorage.removeItem('kalkcpl__probe');
        S.mode = 'localStorage';
      } catch (x) { S.mode = 'memory'; }
    }
    return S;
  })();

  // Simpan antrean saat aplikasi ditutup atau dipindah ke latar belakang (penting di HP).
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', function () { flush(); });

  window.KStore = S;
})();
