/* Kalkulator CPL – pemuat aplikasi dan fitur PWA.
 * Tidak mengubah rumus atau logika hitung: berkas ini hanya memuat app.js setelah
 * penyimpanan siap, lalu menambahkan pemasangan, pembaruan, dan pengingat cadangan.
 */
(function () {
  'use strict';
  var VERSION = '3.15-analisis';
  var IS_FILE = location.protocol === 'file:';
  var DAY = 864e5, REMIND_AFTER = 7 * DAY, SNOOZE = 3 * DAY;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 1. Muat aplikasi setelah penyimpanan siap ---------- */
  function startApp() {
    return new Promise(function (ok, no) {
      var inline = $('kalk-app-src');
      var s = document.createElement('script');
      if (inline) { s.textContent = inline.textContent; document.body.appendChild(s); ok(); return; }
      s.src = 'app/app.js'; s.onload = function () { ok(); };
      s.onerror = function () { no(new Error('app.js gagal dimuat')); };
      document.body.appendChild(s);
    });
  }
  KStore.ready.then(startApp).then(initUI, function (e) {
    document.body.insertAdjacentHTML('afterbegin', '<p style="padding:16px;background:#fde7e9;color:#8a1c1c;margin:0">Aplikasi gagal dimuat. Periksa koneksi lalu muat ulang halaman. (' + String(e && e.message || e) + ')</p>');
  });

  /* ---------- 2. Elemen tampilan ---------- */
  var bar, side, installBtn, statusEl, deferredPrompt = null;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function banner(id, html, actions, tone) {
    var old = $(id); if (old) old.remove();
    var d = document.createElement('div'); d.id = id; d.className = 'pwa-banner' + (tone ? ' ' + tone : ''); d.setAttribute('role', 'status');
    d.innerHTML = '<div class="pwa-msg">' + html + '</div><div class="pwa-act"></div>';
    (actions || []).forEach(function (a) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = a.label; if (a.primary) b.className = 'pri';
      b.onclick = function () { a.run(d); }; d.querySelector('.pwa-act').appendChild(b);
    });
    bar.appendChild(d); return d;
  }
  function closeBanner(id) { var e = $(id); if (e) e.remove(); }

  function initUI() {
    bar = document.createElement('div'); bar.id = 'pwaBar'; document.body.appendChild(bar);
    // Beri ruang di bawah halaman selama spanduk tampil, agar tombol di bawahnya tetap bisa ditekan.
    if (window.ResizeObserver) new ResizeObserver(function () {
      var h = bar.offsetHeight; document.body.style.paddingBottom = h ? (h + 28) + 'px' : '';
    }).observe(bar);
    side = document.createElement('div'); side.id = 'pwaSide'; side.className = 'pwa-side';
    side.innerHTML = '<button type="button" id="pwaInstall" hidden>Pasang aplikasi</button><p id="pwaStatus" class="pwa-status"></p>';
    // Menu samping dibuat aplikasi sedikit belakangan; tempatkan status di atas catatan kaki menu begitu ada.
    document.body.appendChild(side);
    var place = function () {
      var foot = document.querySelector('#side .sb-foot');
      if (foot) { if (side.nextSibling !== foot) foot.parentNode.insertBefore(side, foot); return true; }
      var nav = $('sbNav'); if (nav && nav.parentNode && side.parentNode !== nav.parentNode) nav.parentNode.insertBefore(side, nav.nextSibling);
      return false;
    };
    if (!place() && window.MutationObserver) {
      var mo = new MutationObserver(function () { if (place()) mo.disconnect(); });
      mo.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { mo.disconnect(); }, 15000);
    }
    installBtn = $('pwaInstall'); statusEl = $('pwaStatus');
    setupInstall(); setupStorage(); setupBackupReminder(); setupUpdates();
  }

  /* ---------- 3. Pemasangan ---------- */
  function isStandalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredPrompt = e; if (installBtn) { installBtn.hidden = false; installBtn.textContent = 'Pasang aplikasi'; offerInstall(); } });
  function doInstall() {
    if (deferredPrompt) { deferredPrompt.prompt(); deferredPrompt.userChoice.finally(function () { deferredPrompt = null; installBtn.hidden = true; closeBanner('pwaInst'); }); return; }
    if (isIOS()) iosHelp();
  }
  function offerInstall() {
    // Sekali saja; setelah "Nanti", tombol pasang tetap ada di bagian status.
    if (!bar || IS_FILE || isStandalone() || meta().installDismissed || $('pwaInst')) return;
    if (!deferredPrompt && !isIOS()) return;
    banner('pwaInst', '<b>Pasang Kalkulator CPL di perangkat ini</b> agar bisa dibuka dari layar utama, juga tanpa internet.', [
      { label: 'Pasang', primary: true, run: function () { doInstall(); } },
      { label: 'Nanti', run: function (d) { setMeta({ installDismissed: Date.now() }); d.remove(); } }
    ]);
  }
  window.addEventListener('appinstalled', function () { deferredPrompt = null; if (installBtn) installBtn.hidden = true; closeBanner('pwaInst'); });
  function setupInstall() {
    if (IS_FILE || isStandalone()) return;
    if (deferredPrompt) installBtn.hidden = false;
    if (isIOS()) { installBtn.hidden = false; installBtn.textContent = 'Pasang di iPhone/iPad'; }
    installBtn.onclick = doInstall;
    setTimeout(offerInstall, 1500);
  }
  function iosHelp() {
    var d = $('pwaIos');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'pwaIos'; d.className = 'pwa-dialog';
      d.innerHTML = '<h3>Pasang di iPhone atau iPad</h3><ol>' +
        '<li>Pastikan halaman ini dibuka di <b>Safari</b>.</li>' +
        '<li>Ketuk tombol <b>Bagikan</b> (kotak dengan panah ke atas).</li>' +
        '<li>Gulir lalu pilih <b>Tambah ke Layar Utama</b> (<i>Add to Home Screen</i>).</li>' +
        '<li>Ketuk <b>Tambah</b>. Buka aplikasi dari ikon CPL di layar utama.</li></ol>' +
        '<p class="pwa-note">Data yang sudah diisi di Safari tidak ikut ke aplikasi yang baru dipasang. Cadangkan dulu ke file, lalu pulihkan di aplikasi.</p>' +
        '<form method="dialog"><button class="pri">Mengerti</button></form>';
      document.body.appendChild(d);
    }
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }

  /* ---------- 4. Penyimpanan permanen dan status ---------- */
  var persisted = null;
  function renderStatus() {
    if (!statusEl) return;
    var where = KStore.mode === 'idb' ? 'Data tersimpan di perangkat ini' : KStore.mode === 'localStorage' ? 'Data tersimpan di browser ini (mode terbatas)' : 'Data TIDAK tersimpan';
    var p = persisted === true ? ' · permanen' : '';
    statusEl.textContent = where + p + ' · versi ' + VERSION;
  }
  function setupStorage() {
    renderStatus();
    if (KStore.mode === 'memory') banner('pwaMem', '<b>Browser ini tidak mengizinkan penyimpanan</b> (mungkin mode privat/penyamaran). Isian akan hilang saat halaman ditutup. Buka di jendela biasa.', [], 'warn');
    if (KStore.migrated) banner('pwaMig', 'Data dari versi sebelumnya di browser ini sudah dipindahkan ke penyimpanan baru.', [{ label: 'Tutup', run: function (d) { d.remove(); } }]);
    window.addEventListener('kstore-error', function (e) {
      banner('pwaErr', esc(e.detail.message) + '.', [{ label: 'Cadangkan sekarang', primary: true, run: function () { doBackup(); } }], 'warn');
    });
    if (!navigator.storage || !navigator.storage.persisted) return;
    navigator.storage.persisted().then(function (v) { persisted = v; renderStatus(); });
    // Minta izin permanen setelah ada interaksi (Firefox menampilkan dialog izin).
    var ask = function () {
      document.removeEventListener('pointerdown', ask, true); document.removeEventListener('keydown', ask, true);
      if (persisted || !navigator.storage.persist) return;
      navigator.storage.persist().then(function (v) { persisted = v; renderStatus(); }).catch(function () {});
    };
    document.addEventListener('pointerdown', ask, true); document.addEventListener('keydown', ask, true);
  }

  /* ---------- 5. Pengingat cadangan ---------- */
  var META = 'kalkcpl_meta', userTouched = false, metaTimer = null;
  function meta() { try { return JSON.parse(KStore.getItem(META) || '{}') || {}; } catch (e) { return {}; } }
  function setMeta(patch) { var m = meta(); for (var k in patch) m[k] = patch[k]; KStore.setItem(META, JSON.stringify(m)); return m; }
  function doBackup() { var b = $('libExp'); if (b) b.click(); }
  function fmtAgo(t) { var d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? 'hari ini' : d === 1 ? 'kemarin' : d + ' hari lalu'; }
  function checkReminder() {
    var m = meta(), now = Date.now();
    if (!m.lastChange || (m.lastBackup && m.lastBackup >= m.lastChange)) return closeBanner('pwaBak');
    var base = m.lastBackup || m.firstChange || m.lastChange;
    if (now - base < REMIND_AFTER || now < (m.snoozeUntil || 0)) return;
    var txt = m.lastBackup ? 'Cadangan terakhir ' + fmtAgo(m.lastBackup) + '.' : 'Data di perangkat ini belum pernah dicadangkan.';
    banner('pwaBak', '<b>' + txt + '</b> Simpan salinan ke file agar data aman bila browser menghapusnya atau perangkat diganti.', [
      { label: 'Cadangkan sekarang', primary: true, run: function () { doBackup(); } },
      { label: 'Nanti', run: function (d) { setMeta({ snoozeUntil: Date.now() + SNOOZE }); d.remove(); } }
    ]);
  }
  function setupBackupReminder() {
    var mark = function () { userTouched = true; };
    ['input', 'change', 'click'].forEach(function (ev) { document.addEventListener(ev, mark, true); });
    KStore.onChange(function (k) {
      if (!userTouched || (k !== 'kalkcpl' && k !== 'kalkcpl_lib') || metaTimer) return;
      metaTimer = setTimeout(function () {
        metaTimer = null; var m = meta(), now = Date.now();
        setMeta({ lastChange: now, firstChange: m.firstChange || now });
      }, 2000);
    });
    // Catat cadangan yang berhasil: aplikasi menulis "Cadangan_Kalkulator_CPL_….json diunduh/tersimpan."
    var msg = $('libMsg');
    if (msg && window.MutationObserver) new MutationObserver(function () {
      var ok = msg.querySelector('.ok');
      if (ok && /Cadangan_Kalkulator_CPL_/.test(ok.textContent)) { setMeta({ lastBackup: Date.now(), snoozeUntil: 0 }); closeBanner('pwaBak'); closeBanner('pwaErr'); }
    }).observe(msg, { childList: true, subtree: true, characterData: true });
    setTimeout(checkReminder, 3000); setInterval(checkReminder, 60 * 60 * 1000);
  }

  /* ---------- 6. Service worker dan notifikasi versi baru ---------- */
  function setupUpdates() {
    if (IS_FILE || !('serviceWorker' in navigator)) return;
    var reloading = false, lastCheck = Date.now();
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloading) return; reloading = true; location.reload(); });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      var offer = function (w) {
        banner('pwaUpd', '<b>Versi baru tersedia.</b> Isian Anda tetap aman.', [{ label: 'Muat ulang', primary: true, run: function (d) {
          d.querySelector('.pri').disabled = true;
          KStore.flush().then(function () { w.postMessage({ type: 'SKIP_WAITING' }); });
        } }]);
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 30 * 60 * 1000) { lastCheck = Date.now(); reg.update().catch(function () {}); }
      });
    }).catch(function () {});
  }
})();
