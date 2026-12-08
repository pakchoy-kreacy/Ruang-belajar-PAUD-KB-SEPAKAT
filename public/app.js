const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = d => new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const state = { user: JSON.parse(localStorage.getItem('user') || 'null'), page: 'dashboard', users: [], att: {}, prog: {}, month: null };

// Ikon garis sederhana, dipakai hanya bila memperjelas tombol/menu.
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  group: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M17 11a3 3 0 1 0 0-6M22 21c0-3-2-5-5-5',
  users: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  cal: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  mega: 'M3 11v3l12 5V6L3 11zM15 8a4 4 0 0 1 0 8M7 15l1 5h3',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.4-1.4L17 5l-3-1-1 2h-2L10 4 7 5l.4 2L6 8.3 4 8 3 11l2 1v0l-2 1 1 3 2-.3 1.4 1.4L7 19l3 1 1-2h2l1 2 3-1-.4-2 1.4-1.4 2 .3 1-3z',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21a7 7 0 0 1 14 0',
  tv: 'M3 5h18v12H3zM8 21h8M12 17v4',
  out: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  menu: 'M4 7h16M4 12h16M4 17h16',
  plus: 'M12 5v14M5 12h14',
  bag: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  back: 'M10 6l-6 6 6 6M4 12h16',
  dl: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  check: 'M4 12l5 5L20 6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  photo: 'M3 6h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 10a1.5 1.5 0 1 0 0-.1',
  left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
  print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7',
  task: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12l2.5 2.5L16 9',
  play: 'M8 5l11 7-11 7z',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  up: 'M12 20V8M7 13l5-5 5 5M5 4h14'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
const SUN = `<svg class="sun" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="22" fill="#FFC23D"/>
  <g stroke="#FFC23D" stroke-width="6" stroke-linecap="round">${[0, 45, 90, 135, 180, 225, 270, 315].map(a =>
  `<line x1="50" y1="12" x2="50" y2="20" transform="rotate(${a} 50 50)"/>`).join('')}</g></svg>`;
const tiles = items => `<nav class="tiles" aria-label="Pintasan">${items.map(([p, i, l, sub, c]) =>
  `<button class="tile ${c}" data-act="go:${p}"><span class="ti">${ic(i)}</span><b>${l}</b><span>${sub}</span></button>`).join('')}</nav>`;
const BRAND = `<div class="brand"><img src="/icon.svg" alt=""><div><b>KB SEPAKAT</b><span>Belajar dan tumbuh bersama</span></div></div>`;

async function api(path, method = 'GET', body) {
  const t = localStorage.getItem('token');
  let r;
  try {
    r = await fetch('/api' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch { throw new Error('Tidak ada koneksi internet. Coba lagi saat tersambung.'); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && t) { logout(); throw new Error('Sesi berakhir, silakan masuk lagi.'); }
  if (!r.ok) throw new Error(d.error || 'Terjadi kesalahan. Coba lagi.');
  return d;
}
function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
}
function setSession(d) { localStorage.setItem('token', d.token); localStorage.setItem('user', JSON.stringify(d.user)); state.user = d.user; state.page = 'dashboard'; }
function logout() { localStorage.removeItem('token'); localStorage.removeItem('user'); localStorage.removeItem('mustPin'); state.user = null; document.body.className = ''; boot(); }

const NAV = {
  admin: [['dashboard', 'home', 'Beranda'], ['materials', 'book', 'Materi'], ['tasks', 'task', 'Tugas'], ['attendance', 'check', 'Presensi'], ['progress', 'star', 'Perkembangan'], ['calendar', 'cal', 'Kalender'], ['gallery', 'photo', 'Galeri'], ['ann', 'mega', 'Pengumuman'],
    ['classes', 'group', 'Kelompok'], ['users', 'users', 'Pengguna'], ['years', 'cal', 'Tahun ajaran'], ['settings', 'gear', 'Pengaturan']],
  guru: [['dashboard', 'home', 'Beranda'], ['materials', 'book', 'Materi'], ['tasks', 'task', 'Tugas'], ['attendance', 'check', 'Presensi'], ['progress', 'star', 'Perkembangan'], ['calendar', 'cal', 'Kalender'], ['gallery', 'photo', 'Galeri'], ['ann', 'mega', 'Pengumuman'], ['account', 'me', 'Akun saya']],
  siswa: [['dashboard', 'home', 'Beranda'], ['tasks', 'task', 'Tugas'], ['materials', 'book', 'Materi'], ['myatt', 'check', 'Kehadiran'], ['report', 'star', 'Rapor'], ['calendar', 'cal', 'Kalender'], ['gallery', 'photo', 'Galeri'], ['account', 'me', 'Akun saya']]
};
const ROLE = { admin: 'Admin', guru: 'Guru', siswa: 'Orang tua' };

function boot() {
  if (!state.user) return loginView(localStorage.getItem('lastTab') || 'ortu');
  if (localStorage.getItem('mustPin')) return newPinView();
  shell(); go(state.page);
}

const greet = () => { const h = new Date().getHours(); return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam'; };
const loginFrame = inner => `<div class="login"><div class="login-top">${SUN}<img src="/icon.svg" alt="" class="logo">
  <p class="hi">${greet()}!</p><h1>Ruang Belajar<br>KB SEPAKAT</h1><p>Belajar dan tumbuh bersama</p></div>
  <div class="login-box">${inner}</div></div>`;

// Papan PIN dipakai di login dan saat membuat PIN baru.
function pinPad(el, onDone, { min = 4 } = {}) {
  let pin = '';
  el.innerHTML = `<div class="pin" aria-live="polite"></div><p class="err" role="alert"></p>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}
    <button type="button" data-k="del" aria-label="Hapus angka">${ic('back')}</button><button type="button" data-k="0">0</button>
    <button type="button" data-k="ok" class="primary" aria-label="Lanjut">${ic('check')}</button></div>`;
  const dots = el.querySelector('.pin'), err = el.querySelector('.err');
  const draw = () => { dots.innerHTML = Array.from({ length: Math.max(5, pin.length) }, (_, i) => `<span class="${i < pin.length ? 'on' : ''}"></span>`).join(''); };
  const api_ = {
    error(m) { err.textContent = m; pin = ''; draw(); el.querySelector('.pin').classList.remove('shake'); void el.offsetWidth; el.querySelector('.pin').classList.add('shake'); },
    reset() { pin = ''; err.textContent = ''; draw(); }
  };
  const press = async k => {
    err.textContent = '';
    if (k === 'del') pin = pin.slice(0, -1);
    else if (k === 'ok') { if (pin.length < min) return void (err.textContent = `PIN minimal ${min} angka`); el.classList.add('busy'); await onDone(pin, api_); el.classList.remove('busy'); return; }
    else if (pin.length < 8) pin += k;
    draw();
  };
  el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => press(b.dataset.k));
  document.onkeydown = e => {
    if (!document.body.contains(el) || e.target.tagName === 'SELECT') return;
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') press('ok');
  };
  draw();
  return api_;
}

async function loginView(tab) {
  localStorage.setItem('lastTab', tab);
  const tabs = [['ortu', 'Orang tua'], ['guru', 'Guru'], ['admin', 'Admin']];
  $('#app').innerHTML = loginFrame(`<div class="card login-card">
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="who"></div><div id="pad"></div></div>`);
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => loginView(b.dataset.tab));

  const done = d => { setSession(d); if (d.mustChangePin) localStorage.setItem('mustPin', '1'); boot(); };
  if (tab === 'admin') {
    $('#who').innerHTML = '<p class="lead">Masukkan PIN admin</p>';
    pinPad($('#pad'), async (pin, pad) => { try { done(await api('/login-pin', 'POST', { pin })); } catch (e) { pad.error(e.message); } });
    return;
  }
  $('#who').innerHTML = '<p class="muted">Memuat daftar nama…</p>';
  let o;
  try { o = await api('/login-options'); } catch (e) { $('#who').innerHTML = `<p class="err">${esc(e.message)}</p><button data-r>Coba lagi</button>`; $('[data-r]').onclick = () => loginView(tab); return; }
  const list = tab === 'guru' ? o.guru : o.siswa;
  if (!list.length) { $('#who').innerHTML = `<div class="empty"><p>Belum ada akun ${tab === 'guru' ? 'guru' : 'anak'}. Admin perlu menambahkannya di menu Pengguna.</p></div>`; return; }
  const key = 'last_' + tab, last = Number(localStorage.getItem(key));
  const groups = {};
  if (tab === 'ortu') list.forEach(x => (groups[x.class_name || 'Belum berkelompok'] ||= []).push(x));
  const optsHtml = tab === 'ortu'
    ? Object.entries(groups).map(([g, xs]) => `<optgroup label="${esc(g)}">${xs.map(x => `<option value="${x.id}" ${x.id === last ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')
    : list.map(x => `<option value="${x.id}" ${x.id === last ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  $('#who').innerHTML = `<label for="sel">${tab === 'ortu' ? 'Nama anak' : 'Nama guru'}</label>
    <select id="sel" class="big"><option value="">${tab === 'ortu' ? 'Pilih nama anak…' : 'Pilih nama Anda…'}</option>${optsHtml}</select>
    <p class="lead">Masukkan PIN</p>`;
  pinPad($('#pad'), async (pin, pad) => {
    const id = $('#sel').value;
    if (!id) return pad.error('Pilih nama dulu');
    try { const d = await api('/login', 'POST', { id, pin, as: tab === 'guru' ? 'guru' : 'siswa' }); localStorage.setItem(key, id); done(d); }
    catch (e) { pad.error(e.message); }
  });
  $('#sel').onchange = () => $('#pad .err').textContent = '';
}

function newPinView() {
  let first = null;
  const admin = state.user.role === 'admin';
  $('#app').innerHTML = loginFrame(`<div class="card login-card"><h2 id="np-t">Buat PIN baru</h2>
    <p class="muted" id="np-s">Kamu masih memakai PIN bawaan. Buat PIN sendiri (4-8 angka) supaya akun ${admin ? 'admin' : 'ini'} aman.</p>
    <div id="pad"></div><button class="switch" id="np-out">Batal dan keluar</button></div>`);
  $('#np-out').onclick = () => { localStorage.removeItem('mustPin'); logout(); };
  pinPad($('#pad'), async (pin, pad) => {
    if (pin === '12345' || pin === '67890') return pad.error('Jangan pakai PIN bawaan');
    if (!first) { first = pin; $('#np-t').textContent = 'Ulangi PIN baru'; $('#np-s').textContent = 'Ketik sekali lagi untuk memastikan.'; return pad.reset(); }
    if (pin !== first) { first = null; $('#np-t').textContent = 'Buat PIN baru'; return pad.error('PIN tidak sama. Ulangi dari awal.'); }
    try {
      await api(admin ? '/settings/pin-first' : '/me/pin', 'PUT', { pin });
      localStorage.removeItem('mustPin'); toast('PIN baru disimpan. Ingat baik-baik ya!'); boot();
    } catch (e) { first = null; pad.error(e.message); }
  });
}

/* ---------------- Shell ---------------- */
function shell() {
  const u = state.user;
  document.onkeydown = e => { if (e.key === 'Escape') document.body.classList.remove('menu', 'tv'); };
  $('#app').innerHTML = `<aside id="side">${BRAND}
    <nav aria-label="Menu utama">${NAV[u.role].map(([id, i, l]) => `<button data-p="${id}">${ic(i)} ${l}</button>`).join('')}</nav>
    <div class="who"><b>${esc(u.name)}</b><span class="tag ${u.role}">${ROLE[u.role]}</span>
      <div class="row" style="margin-top:12px"><button class="ghost sm install" id="install">${ic('dl')} Pasang aplikasi</button>
      <button class="ghost sm" id="out">${ic('out')} Keluar</button></div></div>
    </aside><div class="scrim" id="scrim"></div>
    <div class="shell"><header>
      <div class="row"><button class="burger ghost" aria-label="Buka menu" aria-controls="side" id="burger">${ic('menu')}</button><span class="title" id="ptitle"></span></div>
      <div class="row hide-tv">${u.role !== 'siswa' ? `<button class="ghost hide-sm" id="tv" title="Tampilan besar untuk layar kelas">${ic('tv')} Mode TV</button>` : ''}</div>
    </header><main id="main" tabindex="-1"></main></div>`;
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.p));
  $('#burger').onclick = () => document.body.classList.toggle('menu');
  $('#scrim').onclick = () => document.body.classList.remove('menu');
  $('#out').onclick = logout;
  if ($('#tv')) $('#tv').onclick = () => { document.body.classList.add('tv'); document.documentElement.requestFullscreen?.().catch(() => {}); toast('Tekan Esc untuk keluar dari Mode TV'); };
  document.onfullscreenchange = () => { if (!document.fullscreenElement) document.body.classList.remove('tv'); };
  setupInstall();
}

async function go(p, preset) {
  if (preset) Object.assign(state, preset);
  const navKey = p === 'task' ? 'tasks' : p;
  if (!VIEWS[p] || !NAV[state.user.role].some(n => n[0] === navKey)) p = 'dashboard';
  state.page = p;
  document.body.classList.remove('menu');
  const item = NAV[state.user.role].find(n => n[0] === (p === 'task' ? 'tasks' : p));
  $('#ptitle').textContent = item[2];
  document.querySelectorAll('nav button').forEach(b => b.dataset.p === item[0] ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const m = $('#main');
  m.innerHTML = '<p class="muted">Memuat data…</p>';
  try { m.innerHTML = await VIEWS[p](); bind(); }
  catch (e) { m.innerHTML = `<div class="empty"><p>${esc(e.message)}</p><button data-retry>Coba lagi</button></div>`; m.querySelector('[data-retry]').onclick = () => go(p); }
}

const annList = (list, canDel) => list.map(a => `<article class="ann">
  <div class="row between"><h3>${esc(a.title)}</h3>${canDel ? `<button class="sm danger" data-act="del-ann" data-id="${a.id}">Hapus</button>` : ''}</div>
  ${a.body ? `<p>${esc(a.body)}</p>` : ''}<p class="muted small">${esc(a.author || 'Sekolah')} · ${fmtDate(a.created_at)}</p></article>`).join('');

/* ---------------- Views ---------------- */
const VIEWS = {
  async dashboard() {
    const d = await api('/dashboard'), u = state.user;
    const sub = { admin: 'Ini yang perlu diurus hari ini.', guru: 'Kelompok yang Anda dampingi dan kabar sekolah.', siswa: 'Lihat kelompokmu dan kabar terbaru dari sekolah.' }[u.role];
    const hero = `<section class="hero">${SUN}<div class="year">${d.year ? 'Tahun ajaran ' + esc(d.year.label) : 'Tahun ajaran belum ditetapkan'}</div>
      <h1>Halo, ${esc(callName(u.name))}!</h1><p>${sub}</p></section>`;
    const upcoming = `<section class="card"><div class="row between"><h2>Agenda terdekat</h2><button class="sm ghost" data-act="go:calendar">Lihat kalender</button></div>
      ${d.upcoming.length ? `<ul class="agenda">${d.upcoming.map(e => `<li><span class="date">${dayBox(e.date)}</span><span><b>${esc(e.title)}</b>${e.time ? `<br><span class="muted small">${esc(e.time)}</span>` : ''}</span></li>`).join('')}</ul>`
        : '<p class="muted" style="margin:0">Belum ada agenda dalam waktu dekat.</p>'}</section>`;
    const ann = d.announcements.length
      ? `<section class="card"><h2>Pengumuman sekolah</h2>${annList(d.announcements, false)}</section>`
      : `<section class="card"><h2>Pengumuman sekolah</h2><div class="empty"><p>Belum ada pengumuman.</p>${u.role !== 'siswa' ? '<button data-act="new-ann">' + ic('plus') + ' Tulis pengumuman</button>' : ''}</div></section>`;

    if (u.role === 'admin') {
      const s = d.stats, todo = [];
      if (d.pinDefault) todo.push(['PIN admin masih bawaan (12345). Ganti supaya aman.', 'Ganti PIN', 'go:settings']);
      if (!d.year) todo.push(['Belum ada tahun ajaran aktif. Kelompok tidak bisa dibuat.', 'Atur tahun ajaran', 'go:years']);
      if (d.year && s.guru === 0) todo.push(['Belum ada akun guru.', 'Tambah guru', 'go:users']);
      if (d.year && s.kelas === 0) todo.push(['Belum ada kelompok di tahun ajaran ini.', 'Buat kelompok', 'go:classes']);
      if (d.year && s.kelas > 0 && s.belum_dibagi > 0) todo.push([`${s.belum_dibagi} siswa belum masuk kelompok.`, 'Bagi siswa', 'go:classes']);
      return hero + (todo.length ? `<section class="card todo"><h2>Perlu dikerjakan</h2><ol>${todo.map(([t, b, a]) =>
        `<li><span>${t}</span><button class="sm primary" data-act="${a}">${b}</button></li>`).join('')}</ol></section>` : '')
        + `<ul class="facts" aria-label="Ringkasan"><li><b>${s.siswa}</b>siswa</li><li><b>${s.guru}</b>guru</li><li><b>${s.kelas}</b>kelompok</li></ul>` + `<div class="two">${upcoming}${ann}</div>`;
    }
    if (u.role === 'guru') {
      const cls = d.classes.length ? `<div class="grid" style="margin-bottom:18px">${d.classes.map(c => `<section class="card"><h3>${esc(c.name)}</h3>
        <p class="muted small">${c.members.length} anak</p>${c.members.length ? `<ul class="kids">${c.members.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</section>`).join('')}</div>`
        : `<div class="empty" style="margin-bottom:18px"><p>${d.year ? 'Anda belum ditugaskan ke kelompok mana pun. Hubungi admin.' : 'Admin belum menetapkan tahun ajaran.'}</p></div>`;
      const todo = (d.attendanceToday || []).filter(c => c.total > 0 && c.filled < c.total);
      const rev = d.toReview || [];
      const todoCard = todo.length || rev.length ? `<section class="card todo"><h2>Perlu dikerjakan</h2><ol>${todo.map(c =>
        `<li><span>Presensi hari ini <b>${esc(c.name)}</b>: ${c.filled} dari ${c.total} anak terisi.</span><button class="sm primary" data-act="att:${c.id}">Isi presensi</button></li>`).join('')}
        ${rev.map(a => `<li><span>${a.n} kiriman tugas <b>${esc(a.title)}</b> belum dinilai.</span><button class="sm primary" data-act="task:${a.id}">Nilai</button></li>`).join('')}</ol></section>` : '';
      return hero + todoCard + tiles([['materials', 'book', 'Materi', 'Bahan ajar & video', 'c3'], ['tasks', 'task', 'Tugas', 'Beri & nilai tugas', 'c2'], ['attendance', 'check', 'Presensi', 'Isi kehadiran anak', 'c1'], ['progress', 'star', 'Perkembangan', 'Catat capaian anak', 'c4']]) + '<h2>Kelompok saya</h2>' + cls + `<div class="two">${upcoming}${ann}</div>`;
    }
    const st = d.todayStatus ? `<span class="st ${d.todayStatus}">${STATUS[d.todayStatus]} hari ini</span>` : '';
    const cls = d.classes.length ? d.classes.map(c => `<section class="card big-class"><div class="badge">${ic('bag')}</div>
      <div><p class="muted small" style="margin:0">Kelompokmu</p><h2 style="margin:0">${esc(c.name)}</h2><p style="margin:0">Guru: <b>${esc(c.teacher || 'belum ditentukan')}</b></p>${st}</div></section>`).join('')
      : '<div class="empty" style="margin-bottom:18px"><p>Kamu belum masuk kelompok. Sekolah akan segera membaginya.</p></div>';
    const photos = d.photos.length ? `<section class="card"><div class="row between"><h2>Foto kegiatan terbaru</h2><button class="sm ghost" data-act="go:gallery">Semua foto</button></div>
      <div class="strip">${d.photos.map(p => `<img src="${esc(p.url)}" alt="${esc(p.caption || 'Foto kegiatan')}" loading="lazy">`).join('')}</div></section>` : '';
    const tt = d.todoTasks || [];
    const taskCard = tt.length ? `<section class="card todo"><h2>Tugas untuk dikerjakan</h2><ol>${tt.map(a =>
      `<li><span><b>${esc(a.title)}</b>${a.due_date ? `<br><span class="muted small">Batas ${fmtDate(a.due_date)}</span>` : ''}</span><button class="sm primary" data-act="task:${a.id}">Kerjakan</button></li>`).join('')}</ol></section>` : '';
    return hero + cls + taskCard + tiles([['tasks', 'task', 'Tugas', 'Kerjakan & kirim', 'c2'], ['materials', 'book', 'Materi', 'Bahan belajar', 'c3'], ['myatt', 'check', 'Kehadiran', 'Riwayat hadir', 'c1'], ['report', 'star', 'Rapor', 'Perkembangan anak', 'c4']]) + photos + `<div class="two">${upcoming}${ann}</div>`;
  },

  async users() {
    const list = await api('/users'); state.users = list;
    const row = x => `<tr data-s="${esc(x.name.toLowerCase())}"><td><b>${esc(x.name)}</b>${x.role === 'siswa' && x.class_name ? `<br><span class="muted small">${esc(x.class_name)}</span>` : ''}</td>
      <td><span class="tag ${x.role}">${x.role === 'siswa' ? 'Anak / ortu' : ROLE[x.role]}</span></td>
      <td class="hide-sm">${x.role === 'admin' ? '<span class="muted small">PIN admin di Pengaturan</span>' : x.pin_default ? '<span class="tag admin">Masih 12345</span>' : '<span class="muted small">Sudah diganti</span>'}</td>
      <td class="act">${x.role === 'admin' ? '' : `<button class="sm ghost" data-act="reset-pin" data-id="${x.id}" data-name="${esc(x.name)}">Reset PIN</button>
        <button class="sm danger" data-act="del-user" data-id="${x.id}" data-name="${esc(x.name)}">Hapus</button>`}</td></tr>`;
    return `<div class="toolbar"><h1>Pengguna</h1><div class="row"><input type="search" id="q" placeholder="Cari nama" aria-label="Cari pengguna">
      <button class="primary" data-act="new-user">${ic('plus')} Tambah</button></div></div>
      <p class="muted">Guru dan orang tua masuk dengan memilih nama lalu PIN. PIN awal semua akun <b>12345</b>, dan wajib diganti saat pertama masuk.</p>
      <section class="card" style="overflow-x:auto">${list.length ? `<table><thead><tr><th>Nama</th><th>Peran</th><th class="hide-sm">PIN</th><th></th></tr></thead><tbody id="ulist">${list.map(row).join('')}</tbody></table>`
      : '<div class="empty"><p>Belum ada pengguna.</p></div>'}</section>`;
  },

  async years() {
    const list = await api('/years');
    return `<div class="toolbar"><h1>Tahun ajaran</h1><button class="primary" data-act="new-year">${ic('plus')} Tahun ajaran</button></div>
      <section class="card">${list.length ? list.map(y => `<div class="row between ann"><h3 style="margin:0">${esc(y.label)}</h3>
        ${y.active ? '<span class="tag">Sedang aktif</span>' : `<button class="sm" data-act="activate" data-id="${y.id}">Jadikan aktif</button>`}</div>`).join('')
      : '<div class="empty"><p>Belum ada tahun ajaran. Buat satu, lalu jadikan aktif supaya kelompok bisa dibuat.</p><button data-act="new-year">Buat tahun ajaran</button></div>'}</section>`;
  },

  async classes() {
    const [cls, users] = await Promise.all([api('/classes'), api('/users')]);
    state.users = users;
    const placed = new Set(cls.flatMap(c => c.members.map(m => m.id)));
    const waiting = users.filter(u => u.role === 'siswa' && !placed.has(u.id));
    state.waiting = waiting;
    return `<div class="toolbar"><h1>Kelompok</h1><button class="primary" data-act="new-class">${ic('plus')} Kelompok</button></div>
      ${waiting.length && cls.length ? `<p class="card todo" style="padding:.8rem 1rem">${waiting.length} siswa belum masuk kelompok: ${waiting.slice(0, 6).map(w => esc(w.name)).join(', ')}${waiting.length > 6 ? ', …' : ''}</p>` : ''}
      ${cls.length ? `<div class="grid">${cls.map(c => `<section class="card"><div class="row between"><h3 style="margin:0">${esc(c.name)}</h3>
        <button class="sm danger" data-act="del-class" data-id="${c.id}" data-name="${esc(c.name)}">Hapus</button></div>
        <p class="muted small">Guru: ${esc(c.teacher || 'belum ada')} · ${c.members.length} anak</p>
        ${c.members.length ? `<ul class="kids">${c.members.map(m => `<li>${esc(m.name)}<button data-act="rm-member" data-id="${c.id}" data-uid="${m.id}" aria-label="Keluarkan ${esc(m.name)}">×</button></li>`).join('')}</ul>` : ''}
        <button class="sm" style="margin-top:12px" data-act="add-member" data-id="${c.id}">${ic('plus')} Tambah anak</button></section>`).join('')}</div>`
      : '<div class="empty"><p>Belum ada kelompok untuk tahun ajaran aktif.</p><button data-act="new-class">Buat kelompok</button></div>'}`;
  },

  async ann() {
    const d = await api('/dashboard');
    const mine = a => state.user.role === 'admin' || a.author === state.user.name;
    return `<div class="toolbar"><h1>Pengumuman</h1><button class="primary" data-act="new-ann">${ic('plus')} Tulis pengumuman</button></div>
      <section class="card">${d.announcements.length ? d.announcements.map(a => annList([a], mine(a))).join('') : '<div class="empty"><p>Belum ada pengumuman. Yang ditulis di sini tampil di beranda guru, siswa, dan orang tua.</p></div>'}</section>`;
  },

  async materials() {
    const [list, cls] = await Promise.all([api('/materials'), state.user.role === 'siswa' ? [] : api('/classes')]);
    state.myClasses = cls;
    const canEdit = m => state.user.role === 'admin' || (state.user.role === 'guru' && m.by_id === state.user.id);
    const body = m => m.kind === 'video' ? videoBlock(m.url) : m.kind === 'link' ? linkBlock(m.url) : fileList([{ url: m.url, name: m.file_name, mime: m.mime }]);
    return `<div class="toolbar"><h1>Materi belajar</h1>${state.user.role !== 'siswa' ? `<button class="primary" data-act="new-material">${ic('plus')} Tambah materi</button>` : ''}</div>
      ${list.length ? `<div class="mlist">${list.map(m => `<article class="card mat"><div class="row between"><div><span class="tag k-${m.kind}">${{ file: 'File', video: 'Video', link: 'Tautan' }[m.kind]}</span>
        <span class="muted small">${esc(m.class_name)} · ${fmtDate(m.created_at)}</span></div>
        ${canEdit(m) ? `<button class="sm danger" data-act="del-material" data-id="${m.id}">Hapus</button>` : ''}</div>
        <h3>${esc(m.title)}</h3>${m.description ? `<p>${esc(m.description)}</p>` : ''}${body(m)}</article>`).join('')}</div>`
        : `<div class="empty"><p>${state.user.role === 'siswa' ? 'Belum ada materi dari guru.' : 'Belum ada materi. Unggah lembar kerja, lagu, atau tempel tautan video YouTube.'}</p></div>`}`;
  },

  async tasks() {
    const [list, cls] = await Promise.all([api('/assignments'), state.user.role === 'siswa' ? [] : api('/classes')]);
    state.myClasses = cls;
    const due = a => a.due_date ? `Batas ${new Date(a.due_date + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}` : 'Tanpa batas';
    const late = a => a.due_date && a.due_date < todayStr();
    if (state.user.role === 'siswa') {
      return `<h1>Tugas</h1>${list.length ? `<div class="tlist">${list.map(a => {
        const st = a.reviewed ? `<span class="st hadir">Sudah dinilai ${'★'.repeat(a.stars)}</span>` : a.submitted_at ? '<span class="st izin">Terkirim</span>'
          : late(a) ? '<span class="st alpa">Lewat batas</span>' : '<span class="st sakit">Belum dikirim</span>';
        return `<button class="card task" data-act="task:${a.id}"><span><b>${esc(a.title)}</b><span class="muted small">${due(a)}</span></span>${st}</button>`;
      }).join('')}</div>` : '<div class="empty"><p>Belum ada tugas. Hore!</p></div>'}`;
    }
    return `<div class="toolbar"><h1>Tugas</h1><button class="primary" data-act="new-task">${ic('plus')} Buat tugas</button></div>
      ${list.length ? `<div class="tlist">${list.map(a => `<button class="card task" data-act="task:${a.id}"><span><b>${esc(a.title)}</b>
        <span class="muted small">${esc(a.class_name)} · ${due(a)}</span></span>
        <span class="tcount"><b>${a.submitted}/${a.total}</b> terkumpul${a.to_review ? `<span class="st sakit">${a.to_review} perlu dinilai</span>` : ''}</span></button>`).join('')}</div>`
        : '<div class="empty"><p>Belum ada tugas. Buat tugas pertama, misalnya "Gambar keluargaku" atau "Rekam anak bernyanyi".</p></div>'}`;
  },

  async task() {
    const a = await api('/assignments/' + state.taskId); state.task = a;
    const head = `<button class="ghost sm" data-act="go:tasks">${ic('back')} Semua tugas</button>
      <section class="card"><div class="row between"><span class="muted small">${esc(a.class_name)} · dari ${esc(a.author || 'guru')}</span>
        ${a.due_date ? `<span class="tag ${a.due_date < todayStr() ? 'admin' : ''}">Batas ${fmtDate(a.due_date)}</span>` : ''}</div>
        <h1 style="margin-top:.3em">${esc(a.title)}</h1>${a.instructions ? `<p class="pre">${esc(a.instructions)}</p>` : ''}
        ${fileList(a.files)}${a.link ? linkBlock(a.link) : ''}
        ${state.user.role !== 'siswa' && (state.user.role === 'admin' || a.by_id === state.user.id) ? `<button class="sm danger" style="margin-top:14px" data-act="del-task" data-id="${a.id}">Hapus tugas</button>` : ''}</section>`;
    if (state.user.role === 'siswa') {
      const m = a.mine;
      const fb = m && m.reviewed_at ? `<section class="card fb"><h2>Dari guru</h2><p class="stars" aria-label="${m.stars} bintang">${'★'.repeat(m.stars)}${'☆'.repeat(3 - m.stars)}</p>${m.feedback ? `<p class="pre">${esc(m.feedback)}</p>` : ''}</section>` : '';
      return head + fb + `<section class="card"><h2>${m ? 'Kiriman kamu' : 'Kirim tugas'}</h2>
        ${m ? `<p class="muted small">Dikirim ${fmtDate(m.submitted_at)}</p>${fileList(m.files)}${m.note ? `<p class="pre">${esc(m.note)}</p>` : ''}<hr><h3>Kirim ulang</h3>` : ''}
        <form id="subf"><label for="sf">Foto, video, atau rekaman suara</label>
          <input id="sf" type="file" name="files" accept="${ACCEPT_KIRIM}" multiple>
          <p class="muted small">Bisa langsung ambil dari kamera HP. Maks. 50 MB per file.</p>
          <label for="sn">Catatan untuk guru (opsional)</label><textarea id="sn" name="note" rows="3" placeholder="Ceritakan sedikit tentang hasil karya anak">${esc(m?.note || '')}</textarea>
          <p class="small" id="sprog" aria-live="polite"></p><p class="err" role="alert"></p>
          <button class="primary">${ic('up')} ${m ? 'Kirim ulang' : 'Kirim tugas'}</button></form></section>`;
    }
    const done = a.students.filter(s => s.id).length;
    return head + `<h2>Kiriman anak <span class="muted">(${done}/${a.students.length})</span></h2>` + (a.students.length ? a.students.map(s => s.id
      ? `<section class="card sub"><div class="row between"><h3 style="margin:0">${esc(s.name)}</h3><span class="muted small">${fmtDate(s.submitted_at)}</span></div>
        ${fileList(s.files)}${s.note ? `<p class="pre">${esc(s.note)}</p>` : ''}
        <form class="fbf" data-id="${s.id}"><div class="row"><span class="small"><b>Bintang</b></span><div class="seg lv" role="radiogroup" aria-label="Bintang untuk ${esc(s.name)}">
          ${[1, 2, 3].map(n => `<label><input type="radio" name="stars" value="${n}" ${s.stars === n ? 'checked' : ''}><span>${'★'.repeat(n)}</span></label>`).join('')}</div></div>
          <label>Komentar untuk orang tua</label><textarea name="feedback" rows="2" placeholder="mis. Warnanya cerah sekali, hebat!">${esc(s.feedback || '')}</textarea>
          <div class="row" style="margin-top:8px"><button class="sm primary">${s.reviewed_at ? 'Perbarui nilai' : 'Simpan nilai'}</button>${s.reviewed_at ? '<span class="st hadir">Sudah dinilai</span>' : ''}</div></form></section>`
      : `<div class="card pending"><b>${esc(s.name)}</b><span class="muted small">Belum mengirim</span></div>`).join('')
      : '<div class="empty"><p>Belum ada anak di kelompok ini.</p></div>');
  },

  async attendance() {
    const cls = await api('/classes');
    if (!cls.length) return `<h1>Presensi</h1><div class="empty"><p>${state.user.role === 'guru' ? 'Anda belum ditugaskan ke kelompok. Hubungi admin.' : 'Belum ada kelompok di tahun ajaran aktif.'}</p></div>`;
    const a = state.att;
    if (!cls.some(c => c.id === a.class_id)) a.class_id = cls[0].id;
    a.date = a.date || todayStr();
    const d = await api(`/attendance?class_id=${a.class_id}&date=${a.date}`);
    a.rows = d.students;
    return `<div class="toolbar"><h1>Presensi</h1><div class="row">
      <select id="attc" aria-label="Kelompok">${cls.map(c => `<option value="${c.id}" ${c.id === a.class_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <input type="date" id="attd" value="${a.date}" max="${todayStr()}" aria-label="Tanggal"></div></div>
      <section class="card">${d.students.length ? `<div class="row between" style="margin-bottom:8px"><p class="muted" style="margin:0">${fmtDate(a.date)}</p><button class="sm" data-act="all-present">Tandai semua hadir</button></div>
        <form id="attf"><ul class="att">${d.students.map(st => `<li><b>${esc(st.name)}</b><div class="seg" role="radiogroup" aria-label="Status ${esc(st.name)}">
          ${Object.entries(STATUS).map(([k, l]) => `<label class="${k}"><input type="radio" name="s${st.id}" value="${k}" ${st.status === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
          <input name="n${st.id}" value="${esc(st.note || '')}" placeholder="Catatan (opsional)" aria-label="Catatan ${esc(st.name)}"></li>`).join('')}</ul>
        <div class="savebar"><span class="muted small" id="attcount"></span><button class="primary">Simpan presensi</button></div></form>`
      : '<div class="empty"><p>Belum ada anak di kelompok ini. Admin bisa menambahkannya di menu Kelompok.</p></div>'}</section>`;
  },

  async myatt() {
    const d = await api('/my/attendance'), m = d.month;
    return `<h1>Kehadiran</h1><section class="card"><h2>Bulan ini</h2><ul class="facts" style="margin:0">
      ${Object.entries(STATUS).map(([k, l]) => `<li><b>${m[k]}</b>${l.toLowerCase()}</li>`).join('')}</ul></section>
      <section class="card"><h2>Riwayat</h2>${d.rows.length ? `<table><tbody>${d.rows.map(r => `<tr><td>${fmtDate(r.date)}</td><td><span class="st ${r.status}">${STATUS[r.status]}</span></td><td class="hide-sm muted">${esc(r.note)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">Belum ada catatan kehadiran.</p>'}</section>`;
  },

  async progress() {
    const cls = await api('/classes');
    const kids = cls.flatMap(c => c.members.map(m => ({ ...m, cls: c.name })));
    if (!kids.length) return `<h1>Perkembangan anak</h1><div class="empty"><p>Belum ada anak di kelompok ${state.user.role === 'guru' ? 'Anda' : 'mana pun'}.</p></div>`;
    const pr = state.prog;
    if (!kids.some(k => k.id === pr.student_id)) pr.student_id = kids[0].id;
    pr.period = pr.period || 'Semester 1';
    const d = await api(`/progress?student_id=${pr.student_id}&period=${encodeURIComponent(pr.period)}`);
    return `<div class="toolbar"><h1>Perkembangan anak</h1><div class="row">
      <select id="prs" aria-label="Anak">${cls.map(c => `<optgroup label="${esc(c.name)}">${c.members.map(m => `<option value="${m.id}" ${m.id === pr.student_id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>`).join('')}</select>
      <select id="prp" aria-label="Periode">${d.periods.map(x => `<option ${x === pr.period ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
      ${legend()}
      <form id="progf">${d.items.map((it, i) => `<section class="card"><h3>${esc(it.element)}</h3>
        <div class="seg lv" role="radiogroup" aria-label="Capaian ${esc(it.element)}">${d.levels.map(l => `<label><input type="radio" name="l${i}" value="${l}" ${it.level === l ? 'checked' : ''}><span title="${LEVEL[l]}">${l}</span></label>`).join('')}</div>
        <label for="pn${i}">Catatan perkembangan</label><textarea id="pn${i}" name="n${i}" rows="3" placeholder="Ceritakan apa yang sudah bisa dilakukan anak, contoh kejadian, dan saran untuk di rumah.">${esc(it.note)}</textarea></section>`).join('')}
        <div class="savebar"><button type="button" class="ghost" data-act="print-report">${ic('print')} Lihat rapor</button><button class="primary">Simpan</button></div></form>`;
  },

  async report() {
    state.prog.period = state.prog.period || 'Semester 1';
    const d = await api(`/progress?period=${encodeURIComponent(state.prog.period)}`);
    return `<div class="toolbar no-print"><h1>Rapor perkembangan</h1><div class="row"><select id="prp" aria-label="Periode">${d.periods.map(x => `<option ${x === d.period ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <button class="ghost" onclick="print()">${ic('print')} Cetak</button></div></div>${reportHtml(d)}`;
  },

  async calendar() {
    const m = state.month || todayStr().slice(0, 7);
    state.month = m;
    const [list, cls] = await Promise.all([api('/events?month=' + m), state.user.role === 'siswa' ? [] : api('/classes')]);
    state.myClasses = cls;
    const label = new Date(m + '-01T00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    return `<div class="toolbar"><h1>Kalender</h1>${state.user.role !== 'siswa' ? `<button class="primary" data-act="new-event">${ic('plus')} Agenda</button>` : ''}</div>
      <div class="monthnav"><button class="ghost" data-act="month:-1" aria-label="Bulan sebelumnya">${ic('left')}</button><h2>${label}</h2><button class="ghost" data-act="month:1" aria-label="Bulan berikutnya">${ic('right')}</button></div>
      <section class="card">${list.length ? `<ul class="agenda">${list.map(e => `<li><span class="date">${dayBox(e.date)}</span><span style="flex:1"><b>${esc(e.title)}</b>
        <br><span class="muted small">${[e.time, e.class_name || 'Seluruh sekolah'].filter(Boolean).map(esc).join(' · ')}</span>${e.note ? `<br>${esc(e.note)}` : ''}</span>
        ${state.user.role === 'admin' || (state.user.role === 'guru' && e.by_id === state.user.id) ? `<button class="sm danger" data-act="del-event" data-id="${e.id}">Hapus</button>` : ''}</li>`).join('')}</ul>`
        : `<p class="muted" style="margin:0">Belum ada agenda di bulan ini.</p>`}</section>`;
  },

  async gallery() {
    const [list, cls] = await Promise.all([api('/photos'), state.user.role === 'siswa' ? [] : api('/classes')]);
    state.myClasses = cls; state.photos = list;
    return `<div class="toolbar"><h1>Galeri kegiatan</h1>${state.user.role !== 'siswa' ? `<button class="primary" data-act="new-photo">${ic('plus')} Unggah foto</button>` : ''}</div>
      ${list.length ? `<div class="gallery">${list.map((p, i) => `<figure><button class="ph" data-act="view-photo" data-id="${i}" aria-label="Buka foto ${esc(p.caption)}"><img src="${esc(p.url)}" alt="${esc(p.caption || 'Foto kegiatan')}" loading="lazy"></button>
        <figcaption>${esc(p.caption || '')}<span class="muted small">${esc(p.class_name || 'Seluruh sekolah')}</span></figcaption></figure>`).join('')}</div>`
        : `<div class="empty"><p>Belum ada foto kegiatan.${state.user.role !== 'siswa' ? ' Unggah foto pertama supaya orang tua bisa melihat keseruan di sekolah.' : ''}</p></div>`}`;
  },

  async settings() {
    return `<h1>Pengaturan</h1>
      <section class="card"><h2>PIN admin</h2><p class="muted">PIN utama dipakai sehari-hari. PIN cadangan untuk jaga-jaga bila PIN utama lupa. Bawaan: 12345 dan 67890.</p>
      <form id="pinf" style="max-width:360px">
        <label for="pin1">PIN utama baru (4-8 angka)</label><input id="pin1" name="pin" inputmode="numeric" pattern="\\d{4,8}" autocomplete="off" required>
        <label for="pin2">PIN cadangan baru (4-8 angka)</label><input id="pin2" name="backup" inputmode="numeric" pattern="\\d{4,8}" autocomplete="off" required>
        <p class="err" role="alert"></p><button class="primary">Simpan PIN</button></form></section>
`;
  },
  async account() { return `<h1>Akun saya</h1>${pinCard()}`; }
};

const callName = n => { const w = n.trim().split(/\s+/); return /^(bu|ibu|pak|bapak|bunda|ayah|kak)$/i.test(w[0]) && w[1] ? w[0] + ' ' + w[1] : w[0]; };
const STATUS = { hadir: 'Hadir', izin: 'Izin', sakit: 'Sakit', alpa: 'Alpa' };
const LEVEL = { BB: 'Belum Berkembang', MB: 'Mulai Berkembang', BSH: 'Berkembang Sesuai Harapan', BSB: 'Berkembang Sangat Baik' };
const todayStr = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dayBox = d => { const t = new Date(d + 'T00:00'); return `<b>${t.getDate()}</b>${t.toLocaleDateString('id-ID', { month: 'short' })}`; };
const legend = () => `<p class="legend">${Object.entries(LEVEL).map(([k, v]) => `<span><b>${k}</b> ${v}</span>`).join('')}</p>`;
const reportHtml = d => `<article class="card report"><header class="rhead">${BRAND}<div><h2 style="margin:0">Laporan Perkembangan Anak</h2>
  <p class="muted" style="margin:0">${esc(d.period)} · Tahun ajaran ${esc(d.year)}</p></div></header>
  <dl class="ident"><dt>Nama anak</dt><dd>${esc(d.student)}</dd><dt>Kelompok</dt><dd>${esc(d.class?.name || '-')}</dd><dt>Guru</dt><dd>${esc(d.class?.teacher || '-')}</dd></dl>
  ${d.items.map(it => `<section class="relem"><div class="row between"><h3 style="margin:0">${esc(it.element)}</h3>${it.level ? `<span class="tag">${it.level} · ${LEVEL[it.level]}</span>` : '<span class="muted small">Belum dinilai</span>'}</div>
    <p>${it.note ? esc(it.note) : '<span class="muted">Catatan belum diisi.</span>'}</p></section>`).join('')}
  ${legend()}</article>`;
function resizeImage(file, max = 1600) {
  return new Promise((res, rej) => {
    const img = new Image(); img.onerror = () => rej(new Error('File bukan gambar'));
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    img.src = URL.createObjectURL(file);
  });
}

// ---------- File, video, unggah ----------
const ytId = u => { const m = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(u || ''); return m ? m[1] : null; };
const driveId = u => { const m = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/.exec(u || ''); return m ? m[1] : null; };
const embedUrl = u => ytId(u) ? `https://www.youtube-nocookie.com/embed/${ytId(u)}?rel=0` : driveId(u) ? `https://drive.google.com/file/d/${driveId(u)}/preview` : null;
const kindOf = (mime, name = '') => /^image\//.test(mime) ? 'image' : /^video\//.test(mime) ? 'video' : /^audio\//.test(mime) ? 'audio'
  : /pdf/.test(mime) || /\.pdf$/i.test(name) ? 'pdf' : 'doc';
const fileLabel = f => ({ image: 'Foto', video: 'Video', audio: 'Rekaman suara', pdf: 'PDF', doc: 'Dokumen' })[kindOf(f.mime, f.name)];
const fmtSize = n => !n ? '' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB';
// Tampilkan daftar file: foto/video/suara langsung diputar, dokumen sebagai tombol buka
const fileList = files => !files?.length ? '' : `<div class="files">${files.map(f => {
  const k = kindOf(f.mime, f.name);
  if (k === 'image') return `<a class="fthumb" href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy"></a>`;
  if (k === 'video') return `<video class="fvideo" src="${esc(f.url)}" controls preload="metadata"></video>`;
  if (k === 'audio') return `<audio src="${esc(f.url)}" controls preload="none"></audio>`;
  return `<a class="fdoc" href="${esc(f.url)}" target="_blank" rel="noopener">${ic('file')}<span><b>${esc(f.name || 'Dokumen')}</b><span class="muted small">${fileLabel(f)} ${fmtSize(f.size)}</span></span></a>`;
}).join('')}</div>`;
const videoBlock = url => embedUrl(url)
  ? `<div class="embed"><iframe src="${esc(embedUrl(url))}" title="Video" allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe></div>`
  : `<a class="fdoc" href="${esc(url)}" target="_blank" rel="noopener">${ic('play')}<span><b>Buka video</b><span class="muted small">${esc(url)}</span></span></a>`;
const linkBlock = url => ytId(url) || driveId(url) ? videoBlock(url)
  : `<a class="fdoc" href="${esc(url)}" target="_blank" rel="noopener">${ic('link')}<span><b>Buka tautan</b><span class="muted small">${esc(url.replace(/^https?:\/\//, '').slice(0, 60))}</span></span></a>`;

let blobLib;
async function uploadFiles(files, folder, onStatus) {
  blobLib ||= await import('/vendor/blob-client.js');
  const out = [];
  for (const [i, f0] of [...files].entries()) {
    let f = f0;
    if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name} terlalu besar (maks. 50 MB)`);
    if (/^image\/(jpeg|png|webp|heic)$/.test(f.type) && f.size > 600 * 1024) {
      try { const data = await resizeImage(f); f = new File([await (await fetch(data)).blob()], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }); } catch {}
    }
    const safe = f.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').slice(-60) || 'file';
    const b = await blobLib.upload(`${folder}/${safe}`, f, {
      access: 'public', handleUploadUrl: '/api/blob-upload', clientPayload: localStorage.getItem('token'), contentType: f.type || undefined,
      multipart: f.size > 8 * 1024 * 1024,
      onUploadProgress: e => onStatus?.(`Mengunggah ${i + 1} dari ${files.length}: ${Math.round(e.percentage)}%`)
    });
    out.push({ url: b.url, name: f0.name, mime: f.type, size: f.size });
  }
  return out;
}
const ACCEPT_MATERI = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,image/*,video/*,audio/*';
const ACCEPT_KIRIM = 'image/*,video/*,audio/*,.pdf';

const pinCard = () => `<section class="card"><h2>Ganti PIN</h2><p class="muted">PIN dipakai setiap kali masuk. Jangan beri tahu orang lain.</p>
  <form id="pinme" style="max-width:360px">
  <label for="o">PIN lama</label><input id="o" name="old" type="password" inputmode="numeric" pattern="\\d{4,8}" autocomplete="current-password" required>
  <label for="n">PIN baru (4-8 angka)</label><input id="n" name="pin" type="password" inputmode="numeric" pattern="\\d{4,8}" autocomplete="new-password" required>
  <p class="err" role="alert"></p><button class="primary">Simpan PIN</button></form>
  <p class="muted small" style="margin-top:12px">Lupa PIN? Minta admin menekan "Reset PIN", lalu masuk dengan 12345.</p></section>`;

/* ---------------- Dialog & aksi ---------------- */
function modal(title, fields, onSubmit, okText = 'Simpan') {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<h2>${title}</h2><form>${fields}<p class="err" role="alert"></p>
    <div class="row" style="margin-top:.6em"><button class="primary">${okText}</button><button type="button" class="ghost" data-x>Batal</button></div></form>`;
  document.body.appendChild(dlg); dlg.showModal();
  dlg.addEventListener('close', () => dlg.remove());
  dlg.querySelector('[data-x]').onclick = () => dlg.close();
  const mk = dlg.querySelector('#mk');
  if (mk) mk.onchange = () => { const k = mk.querySelector('input:checked').value; dlg.querySelector('#mk-file').hidden = k !== 'file'; dlg.querySelector('#mk-url').hidden = k === 'file';
    dlg.querySelector('#m4').placeholder = k === 'video' ? 'https://youtu.be/...' : 'https://...'; };
  dlg.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector('.primary'); b.disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(e.target))); dlg.close(); go(state.page); }
    catch (er) { dlg.querySelector('.err').textContent = er.message; b.disabled = false; }
  };
}
const confirmBox = (msg, fn) => modal('Yakin?', `<p>${msg}</p>`, fn, 'Ya, hapus');
const opts = arr => arr.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');

const ACTS = {
  'new-user': () => modal('Tambah pengguna', `<label for="a3">Peran</label><select id="a3" name="role"><option value="siswa">Anak (dipakai orang tua)</option><option value="guru">Guru</option></select>
    <label for="a1">Nama lengkap</label><input id="a1" name="name" placeholder="Nama sesuai akta / nama panggilan guru" required>
    <p class="muted small">Akun langsung bisa dipakai dengan PIN <b>12345</b>. Saat pertama masuk, pemiliknya diminta membuat PIN sendiri.</p>`,
    b => api('/users', 'POST', b).then(() => toast('Pengguna ditambahkan'))),
  'reset-pin': (id, _u, name) => modal('Reset PIN', `<p>PIN <b>${esc(name)}</b> akan kembali ke <b>12345</b> dan wajib diganti saat masuk berikutnya.</p>`,
    () => api(`/users/${id}/pin-reset`, 'PUT').then(() => toast('PIN direset ke 12345')), 'Reset PIN'),
  'del-user': (id, _u, name) => confirmBox(`Hapus akun <b>${esc(name)}</b>? Data kelompoknya ikut terhapus.`, () => api('/users/' + id, 'DELETE')),
  'new-year': () => modal('Tahun ajaran baru', '<label for="y1">Nama</label><input id="y1" name="label" placeholder="2026/2027" required>', b => api('/years', 'POST', b)),
  activate: id => api(`/years/${id}/activate`, 'POST').then(() => { toast('Tahun ajaran aktif diganti'); go('years'); }),
  'new-class': () => {
    const gurus = state.users.filter(u => u.role === 'guru');
    return modal('Kelompok baru', `<label for="c1">Nama kelompok</label><input id="c1" name="name" placeholder="mis. Kelompok Matahari" required>
      <label for="c2">Guru pendamping</label><select id="c2" name="teacher_id"><option value="">Belum ditentukan</option>${opts(gurus)}</select>
      ${gurus.length ? '' : '<p class="muted small">Belum ada akun guru. Tambahkan di menu Pengguna.</p>'}`, b => api('/classes', 'POST', b));
  },
  'del-class': (id, _u, name) => confirmBox(`Hapus kelompok <b>${esc(name)}</b>? Anak-anaknya jadi belum berkelompok.`, () => api('/classes/' + id, 'DELETE')),
  'add-member': id => {
    const list = state.waiting.length ? state.waiting : state.users.filter(u => u.role === 'siswa');
    if (!list.length) return toast('Belum ada akun siswa. Tambahkan di menu Pengguna.');
    return modal('Tambah anak ke kelompok', `<label for="m1">Anak</label><select id="m1" name="user_id">${opts(list)}</select>
      ${state.waiting.length ? '' : '<p class="muted small">Semua anak sudah berkelompok. Memilih di sini akan memindahkannya.</p>'}`, b => api(`/classes/${id}/members`, 'POST', b));
  },
  'rm-member': (id, uid) => api(`/classes/${id}/members/${uid}`, 'DELETE').then(() => go('classes')),
  'new-ann': () => modal('Tulis pengumuman', '<label for="n1">Judul</label><input id="n1" name="title" required><label for="n2">Isi</label><textarea id="n2" name="body" rows="5"></textarea>',
    b => api('/announcements', 'POST', b).then(() => toast('Pengumuman diterbitkan'))),
  'all-present': () => document.querySelectorAll('#attf input[value=hadir]').forEach(r => { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }),
  'print-report': async () => {
    const pr = state.prog, d = await api(`/progress?student_id=${pr.student_id}&period=${encodeURIComponent(pr.period)}`);
    const dlg = document.createElement('dialog'); dlg.className = 'wide';
    dlg.innerHTML = reportHtml(d) + `<div class="row no-print"><button class="primary" onclick="print()">${ic('print')} Cetak</button><button class="ghost" data-x>Tutup</button></div>`;
    document.body.appendChild(dlg); dlg.showModal(); document.body.classList.add('printing');
    dlg.addEventListener('close', () => { dlg.remove(); document.body.classList.remove('printing'); });
    dlg.querySelector('[data-x]').onclick = () => dlg.close();
  },
  'new-event': () => {
    const cls = state.myClasses, admin = state.user.role === 'admin';
    if (!admin && !cls.length) return toast('Anda belum punya kelompok.');
    return modal('Agenda baru', `<label for="e1">Kegiatan</label><input id="e1" name="title" placeholder="mis. Kunjungan ke kebun" required>
      <div class="row"><div style="flex:1"><label for="e2">Tanggal</label><input id="e2" type="date" name="date" value="${todayStr()}" required></div>
      <div style="flex:1"><label for="e3">Jam (opsional)</label><input id="e3" name="time" placeholder="08.00-10.00"></div></div>
      <label for="e4">Untuk</label><select id="e4" name="class_id">${admin ? '<option value="">Seluruh sekolah</option>' : ''}${opts(cls)}</select>
      <label for="e5">Keterangan (opsional)</label><textarea id="e5" name="note" rows="3" placeholder="mis. Bawa topi dan botol minum"></textarea>`,
      b => api('/events', 'POST', b).then(() => { state.month = b.date.slice(0, 7); toast('Agenda ditambahkan'); }));
  },
  'del-event': id => confirmBox('Hapus agenda ini?', () => api('/events/' + id, 'DELETE')),
  'new-photo': () => {
    const cls = state.myClasses, admin = state.user.role === 'admin';
    if (!admin && !cls.length) return toast('Anda belum punya kelompok.');
    return modal('Unggah foto', `<label for="f1">Foto (bisa pilih beberapa)</label><input id="f1" type="file" name="file" accept="image/*" multiple required>
      <label for="f2">Keterangan</label><input id="f2" name="caption" placeholder="mis. Bermain pasir di halaman">
      <label for="f3">Bisa dilihat oleh</label><select id="f3" name="class_id">${admin ? '<option value="">Seluruh sekolah</option>' : ''}${opts(cls)}</select>
      <p class="muted small">Foto diperkecil otomatis sebelum diunggah. Pastikan orang tua setuju anaknya difoto.</p><p class="small" id="fprog" aria-live="polite"></p>`,
      async () => {
        const f = document.querySelector('dialog #f1'), files = [...f.files], cap = document.querySelector('dialog #f2').value, cid = document.querySelector('dialog #f3').value;
        let i = 0;
        for (const file of files) {
          document.querySelector('#fprog').textContent = `Mengunggah ${++i} dari ${files.length}…`;
          await api('/photos', 'POST', { data: await resizeImage(file), caption: cap, class_id: cid });
        }
        toast(files.length + ' foto diunggah');
      }, 'Unggah');
  },
  'view-photo': i => {
    const p = state.photos[i], dlg = document.createElement('dialog'); dlg.className = 'wide photo';
    const mine = state.user.role === 'admin' || (state.user.role === 'guru' && p.by_id === state.user.id);
    dlg.innerHTML = `<img src="${esc(p.url)}" alt="${esc(p.caption || 'Foto kegiatan')}"><p><b>${esc(p.caption || '')}</b> <span class="muted small">${fmtDate(p.created_at)}</span></p>
      <div class="row"><a href="${esc(p.url)}" download target="_blank" rel="noopener"><button type="button" class="ghost">${ic('dl')} Simpan</button></a>
      ${mine ? '<button type="button" class="danger" data-del>Hapus</button>' : ''}<button type="button" class="ghost" data-x>Tutup</button></div>`;
    document.body.appendChild(dlg); dlg.showModal();
    dlg.addEventListener('close', () => dlg.remove());
    dlg.querySelector('[data-x]').onclick = () => dlg.close();
    const del = dlg.querySelector('[data-del]');
    if (del) del.onclick = async () => { if (!confirm('Hapus foto ini?')) return; await api('/photos/' + p.id, 'DELETE').catch(e => toast(e.message)); dlg.close(); go('gallery'); };
  },
  'new-material': () => {
    const cls = state.myClasses;
    if (!cls.length) return toast('Belum ada kelompok di tahun ajaran aktif.');
    return modal('Tambah materi', `<label for="m0">Kelompok</label><select id="m0" name="class_id">${opts(cls)}</select>
      <label for="m1">Judul</label><input id="m1" name="title" placeholder="mis. Lagu Pelangi-pelangi" required>
      <label for="m2">Keterangan (opsional)</label><textarea id="m2" name="description" rows="2" placeholder="mis. Putar bersama anak sebelum tidur"></textarea>
      <label>Jenis</label><div class="seg lv" role="radiogroup" id="mk">
        <label><input type="radio" name="kind" value="file" checked><span>${ic('file')} File</span></label>
        <label><input type="radio" name="kind" value="video"><span>${ic('play')} Video YouTube</span></label>
        <label><input type="radio" name="kind" value="link"><span>${ic('link')} Tautan lain</span></label></div>
      <div id="mk-file"><label for="m3">File</label><input id="m3" type="file" name="file" accept="${ACCEPT_MATERI}">
        <p class="muted small">PDF, Word, PowerPoint, Excel, gambar, video, atau audio. Maks. 50 MB.</p></div>
      <div id="mk-url" hidden><label for="m4">Tautan</label><input id="m4" name="url" type="url" inputmode="url" placeholder="https://youtu.be/...">
        <p class="muted small">Video YouTube dan Google Drive langsung bisa diputar di aplikasi.</p></div>
      <p class="small" id="mprog" aria-live="polite"></p>`,
      async b => {
        const payload = { class_id: b.class_id, title: b.title, description: b.description, kind: b.kind };
        if (b.kind === 'file') {
          const f = $('dialog #m3').files;
          if (!f.length) throw new Error('Pilih file dulu');
          const [up] = await uploadFiles(f, 'materi', t => $('#mprog').textContent = t);
          Object.assign(payload, { url: up.url, file_name: up.name, mime: up.mime });
        } else {
          payload.url = (b.url || '').trim();
          if (!/^https:\/\//.test(payload.url)) throw new Error('Tautan harus diawali https://');
        }
        await api('/materials', 'POST', payload); toast('Materi ditambahkan');
      }, 'Simpan');
  },
  'del-material': id => confirmBox('Hapus materi ini?', () => api('/materials/' + id, 'DELETE')),
  'new-task': () => {
    const cls = state.myClasses;
    if (!cls.length) return toast('Belum ada kelompok di tahun ajaran aktif.');
    return modal('Buat tugas', `<label for="t0">Kelompok</label><select id="t0" name="class_id">${opts(cls)}</select>
      <label for="t1">Judul tugas</label><input id="t1" name="title" placeholder="mis. Gambar keluargaku" required>
      <label for="t2">Petunjuk untuk orang tua</label><textarea id="t2" name="instructions" rows="4" placeholder="Jelaskan langkahnya. Contoh: Ajak anak menggambar anggota keluarga, lalu foto hasilnya."></textarea>
      <label for="t3">Batas pengumpulan (opsional)</label><input id="t3" type="date" name="due_date" min="${todayStr()}">
      <label for="t4">Lampiran (opsional)</label><input id="t4" type="file" name="att" accept="${ACCEPT_MATERI}" multiple>
      <label for="t5">Tautan video (opsional)</label><input id="t5" name="link" type="url" inputmode="url" placeholder="https://youtu.be/...">
      <p class="small" id="tprog" aria-live="polite"></p>`,
      async b => {
        const link = (b.link || '').trim();
        if (link && !/^https:\/\//.test(link)) throw new Error('Tautan harus diawali https://');
        const fl = $('dialog #t4').files;
        const files = fl.length ? await uploadFiles(fl, 'tugas', t => $('#tprog').textContent = t) : [];
        await api('/assignments', 'POST', { class_id: b.class_id, title: b.title, instructions: b.instructions, due_date: b.due_date, link, files });
        toast('Tugas dibuat');
      }, 'Buat tugas');
  },
  'del-task': id => modal('Yakin?', '<p>Hapus tugas ini beserta semua kiriman anak?</p>', async () => { await api('/assignments/' + id, 'DELETE'); state.page = 'tasks'; }, 'Ya, hapus'),
  'del-ann': id => confirmBox('Hapus pengumuman ini?', () => api('/announcements/' + id, 'DELETE'))
};

function bind() {
  document.querySelectorAll('#main [data-act]').forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a.startsWith('go:')) return go(a.slice(3));
    if (a.startsWith('task:')) return go('task', { taskId: Number(a.slice(5)) });
    if (a.startsWith('att:')) return go('attendance', { att: { class_id: Number(a.slice(4)) } });
    if (a.startsWith('month:')) {
      const [y, m] = state.month.split('-').map(Number), d = new Date(y, m - 1 + Number(a.slice(6)), 1);
      return go('calendar', { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
    }
    Promise.resolve(ACTS[a](b.dataset.id, b.dataset.uid, b.dataset.name)).catch(e => toast(e.message));
  });
  const q = $('#q');
  if (q) q.oninput = () => document.querySelectorAll('#ulist tr').forEach(tr => tr.hidden = !tr.dataset.s.includes(q.value.toLowerCase()));
  const form = (id, path, msg) => {
    const f = $(id); if (!f) return;
    f.onsubmit = async e => {
      e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; f.querySelector('.err').textContent = '';
      try { await api(path, 'PUT', Object.fromEntries(new FormData(f))); f.reset(); toast(msg); }
      catch (er) { f.querySelector('.err').textContent = er.message; }
      b.disabled = false;
    };
  };
  const sf = $('#subf');
  if (sf) sf.onsubmit = async e => {
    e.preventDefault(); const b = sf.querySelector('.primary'), err = sf.querySelector('.err'); b.disabled = true; err.textContent = '';
    try {
      const fl = $('#sf').files, note = $('#sn').value.trim();
      if (!fl.length && !note && !state.task.mine) throw new Error('Pilih foto/video atau tulis catatan dulu');
      const files = fl.length ? await uploadFiles(fl, 'kiriman', t => $('#sprog').textContent = t) : (state.task.mine?.files || []);
      await api(`/assignments/${state.task.id}/submission`, 'PUT', { note, files });
      toast('Tugas terkirim. Terima kasih!'); go('task');
    } catch (er) { err.textContent = er.message; b.disabled = false; $('#sprog').textContent = ''; }
  };
  document.querySelectorAll('.fbf').forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const b = f.querySelector('.primary'); b.disabled = true;
    try { await api(`/submissions/${f.dataset.id}/feedback`, 'PUT', Object.fromEntries(new FormData(f))); toast('Nilai disimpan'); go('task'); }
    catch (er) { toast(er.message); b.disabled = false; }
  });
  form('#pinf', '/settings/pin', 'PIN admin disimpan');
  if ($('#attc')) {
    $('#attc').onchange = e => go('attendance', { att: { class_id: Number(e.target.value), date: state.att.date } });
    $('#attd').onchange = e => go('attendance', { att: { class_id: state.att.class_id, date: e.target.value } });
  }
  const af = $('#attf');
  if (af) {
    const count = () => { const n = af.querySelectorAll('input[type=radio]:checked').length; $('#attcount').textContent = `${n} dari ${state.att.rows.length} anak sudah ditandai`; };
    af.onchange = count; count();
    af.onsubmit = async e => {
      e.preventDefault(); const b = af.querySelector('.primary'); b.disabled = true;
      const fd = new FormData(af);
      try {
        await api('/attendance', 'POST', { class_id: state.att.class_id, date: state.att.date,
          items: state.att.rows.map(r => ({ student_id: r.id, status: fd.get('s' + r.id), note: fd.get('n' + r.id) })) });
        toast('Presensi disimpan');
      } catch (er) { toast(er.message); }
      b.disabled = false;
    };
  }
  if ($('#prs')) $('#prs').onchange = e => go('progress', { prog: { ...state.prog, student_id: Number(e.target.value) } });
  if ($('#prp')) $('#prp').onchange = e => go(state.page, { prog: { ...state.prog, period: e.target.value } });
  const pf = $('#progf');
  if (pf) pf.onsubmit = async e => {
    e.preventDefault(); const b = pf.querySelector('.primary'); b.disabled = true;
    const fd = new FormData(pf), els = [...pf.querySelectorAll('section h3')].map(h => h.textContent);
    try {
      await api('/progress', 'PUT', { student_id: state.prog.student_id, period: state.prog.period,
        items: els.map((el, i) => ({ element: el, level: fd.get('l' + i) || '', note: fd.get('n' + i) || '' })) });
      toast('Catatan perkembangan disimpan');
    } catch (er) { toast(er.message); }
    b.disabled = false;
  };
  form('#pinme', '/me/pin', 'PIN diganti');
  $('#main').focus({ preventScroll: true });
}

/* ---------------- PWA ---------------- */
let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; setupInstall(); });
function setupInstall() {
  const b = $('#install'); if (!b || !deferredInstall) return;
  b.style.display = 'inline-flex';
  b.onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; b.style.display = 'none'; };
}
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));

boot();
