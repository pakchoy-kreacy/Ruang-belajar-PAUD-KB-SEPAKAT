const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = d => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const state = { user: JSON.parse(localStorage.getItem('user') || 'null'), page: 'dashboard' };

async function api(path, method = 'GET', body) {
  const t = localStorage.getItem('token');
  const r = await fetch('/api' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && t) { logout(); throw new Error('Sesi berakhir'); }
  if (!r.ok) throw new Error(d.error || 'Gagal');
  return d;
}
function setSession(d) { localStorage.setItem('token', d.token); localStorage.setItem('user', JSON.stringify(d.user)); state.user = d.user; }
function logout() { localStorage.clear(); state.user = null; boot(); }

const NAV = {
  admin: [['dashboard', '🏡', 'Dashboard'], ['classes', '🏫', 'Kelompok'], ['users', '👥', 'Pengguna'], ['years', '🗓️', 'Tahun ajaran'], ['ann', '📣', 'Pengumuman']],
  guru: [['dashboard', '🏡', 'Dashboard'], ['ann', '📣', 'Pengumuman']],
  siswa: [['dashboard', '🏡', 'Dashboard']]
};
const ROLE_LABEL = { admin: 'Admin', guru: 'Guru', siswa: 'Siswa' };

async function boot() {
  document.body.classList.remove('menu');
  if (!state.user) {
    let needsSetup = false;
    try { needsSetup = (await api('/status')).needsSetup; } catch (e) { return loginView(false, e.message); }
    return loginView(needsSetup);
  }
  shell();
  go(state.page);
}

function loginView(setup, fatal = '') {
  $('#app').innerHTML = `<div class="login"><div class="card">
    <div class="brand"><span class="logo">🌷</span><div><strong>KB SEPAKAT</strong><small>BELAJAR DAN TUMBUH BERSAMA</small></div></div>
    <h2>${setup ? 'Buat akun Admin Utama' : 'Masuk'}</h2>
    <form id="f">
      ${setup ? '<label>Nama lengkap</label><input name="name" required>' : ''}
      <label>Username</label><input name="username" autocomplete="username" required>
      <label>Sandi${setup ? ' (min. 6 karakter)' : ''}</label><input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required>
      <p class="err" id="err">${esc(fatal)}</p>
      <button class="primary" style="width:100%">${setup ? 'Buat & masuk' : 'Masuk'}</button>
    </form></div></div>`;
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { setSession(await api(setup ? '/setup' : '/login', 'POST', Object.fromEntries(new FormData(e.target)))); boot(); }
    catch (er) { $('#err').textContent = er.message; }
  };
}

function shell() {
  const u = state.user;
  $('#app').innerHTML = `<aside>
    <div class="brand"><span class="logo">🌷</span><div><strong>KB SEPAKAT</strong><small>BELAJAR DAN TUMBUH BERSAMA</small></div></div>
    <nav>${NAV[u.role].map(([id, ic, l]) => `<button data-p="${id}">${ic} ${l}</button>`).join('')}</nav></aside>
    <div class="shell"><header>
      <div class="row"><button class="hamburger" aria-label="Menu" id="burger">☰</button><span class="muted hide-sm">🌤️ Ruang belajar PAUD KB SEPAKAT</span></div>
      <div class="row"><div><strong>${esc(u.name)}</strong><br><small class="muted">${ROLE_LABEL[u.role]}</small></div>
        <button id="tv" class="hide-sm">📺 TV</button><button id="out">Keluar</button></div>
    </header><main id="main"></main></div>`;
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.p));
  $('#burger').onclick = () => document.body.classList.toggle('menu');
  $('#out').onclick = logout;
  $('#tv').onclick = () => { document.body.classList.toggle('tv'); if (document.body.classList.contains('tv')) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); };
}

async function go(p) {
  state.page = p;
  document.body.classList.remove('menu');
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.p === p));
  const m = $('#main');
  m.innerHTML = '<p class="muted">Memuat…</p>';
  try { m.innerHTML = await VIEWS[p](); bind(p); } catch (e) { m.innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
}

const annList = (list, canDel) => list.length
  ? list.map(a => `<div class="ann"><div class="row between"><strong>${esc(a.title)}</strong>${canDel ? `<button class="sm danger" data-act="del-ann" data-id="${a.id}">Hapus</button>` : ''}</div>
      <p>${esc(a.body)}</p><small class="muted">${esc(a.author || '—')} · ${fmtDate(a.created_at)}</small></div>`).join('')
  : '<div class="empty">🌱 Belum ada pengumuman.</div>';

const VIEWS = {
  async dashboard() {
    const d = await api('/dashboard'), u = state.user;
    const hero = `<section class="hero"><span class="badge">🗓️ ${d.year ? 'Tahun ajaran ' + esc(d.year.label) : 'Tahun ajaran belum ditetapkan'}</span>
      <h1>Halo, ${esc(u.name)}! 👋</h1><p>${{ admin: 'Ringkasan sekolah, kelompok, dan pengumuman.', guru: 'Kelompok yang Anda ampu dan informasi sekolah.', siswa: 'Kelompok belajarmu dan kabar terbaru.' }[u.role]}</p></section>`;
    const warn = !d.year ? `<div class="notice">${u.role === 'admin' ? 'Tetapkan tahun ajaran aktif di menu Tahun ajaran.' : 'Admin belum menetapkan tahun ajaran aktif.'}</div>` : '';
    let mid = '';
    if (u.role === 'admin') {
      const s = d.stats;
      mid = `<div class="stats"><div class="stat a">Siswa aktif<strong>${s.siswa}</strong></div><div class="stat b">Guru aktif<strong>${s.guru}</strong></div>
        <div class="stat c">Kelompok · tahun aktif<strong>${s.kelas}</strong></div><div class="stat d">Siswa belum dibagi<strong>${s.belum_dibagi}</strong></div></div>`;
    } else if (u.role === 'guru') {
      mid = `<h2>Kelompok saya</h2>` + (d.classes.length ? `<div class="grid">${d.classes.map(c => `<div class="card"><h3>${esc(c.name)}</h3><span class="badge mint">${c.jumlah} siswa</span></div>`).join('')}</div>` : '<div class="empty">Belum ada kelompok yang diampu.</div>');
    } else {
      mid = `<h2>Kelompokku</h2>` + (d.classes.length ? `<div class="grid">${d.classes.map(c => `<div class="card"><h3>🎒 ${esc(c.name)}</h3><span class="muted">Guru: ${esc(c.teacher || '—')}</span></div>`).join('')}</div>` : '<div class="empty">Kamu belum masuk kelompok.</div>');
    }
    return hero + warn + mid + `<section class="card"><h2>📣 Pengumuman sekolah</h2>${annList(d.announcements, false)}</section>`;
  },

  async users() {
    const list = await api('/users');
    return `<div class="row between"><h1>Pengguna</h1><button class="primary" data-act="new-user">+ Pengguna</button></div>
      <div class="card" style="overflow-x:auto"><table><tr><th>Nama</th><th>Username</th><th>Peran</th><th></th></tr>
      ${list.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.username)}</td><td><span class="badge ${x.role === 'admin' ? 'coral' : x.role === 'guru' ? 'mint' : ''}">${ROLE_LABEL[x.role]}</span></td>
        <td style="text-align:right">${x.id === state.user.id ? '' : `<button class="sm danger" data-act="del-user" data-id="${x.id}">Hapus</button>`}</td></tr>`).join('')}</table></div>`;
  },

  async years() {
    const list = await api('/years');
    return `<div class="row between"><h1>Tahun ajaran</h1><button class="primary" data-act="new-year">+ Tahun ajaran</button></div>
      <div class="card">${list.length ? list.map(y => `<div class="row between ann"><strong>${esc(y.label)} ${y.active ? '<span class="badge mint">Aktif</span>' : ''}</strong>
        ${y.active ? '' : `<button class="sm" data-act="activate" data-id="${y.id}">Jadikan aktif</button>`}</div>`).join('') : '<div class="empty">Belum ada tahun ajaran.</div>'}</div>`;
  },

  async classes() {
    const [cls, users] = await Promise.all([api('/classes'), api('/users')]);
    state.users = users;
    return `<div class="row between"><h1>Kelompok</h1><button class="primary" data-act="new-class">+ Kelompok</button></div>
      ${cls.length ? `<div class="grid">${cls.map(c => `<div class="card"><div class="row between"><h3>${esc(c.name)}</h3><button class="sm danger" data-act="del-class" data-id="${c.id}">Hapus</button></div>
        <p class="muted">Guru: ${esc(c.teacher || '—')}</p>
        ${c.members.length ? c.members.map(m => `<div class="row between"><span>${esc(m.name)}</span><button class="sm" data-act="rm-member" data-id="${c.id}" data-uid="${m.id}">✕</button></div>`).join('') : '<small class="muted">Belum ada siswa</small>'}
        <button class="sm" style="margin-top:.8em" data-act="add-member" data-id="${c.id}">+ Siswa</button></div>`).join('')}</div>` : '<div class="empty">Belum ada kelompok untuk tahun ajaran aktif.</div>'}`;
  },

  async ann() {
    const d = await api("/dashboard");
    return `<div class="row between"><h1>Pengumuman</h1><button class="primary" data-act="new-ann">+ Pengumuman</button></div>
      <div class="card">${annList(d.announcements, true)}</div>`;
  }
};

function modal(title, fields, onSubmit) {
  const dlg = document.createElement('dialog');
  dlg.innerHTML = `<h2>${title}</h2><form>${fields}<p class="err"></p><div class="row" style="margin-top:1em"><button class="primary">Simpan</button><button type="button" data-x>Batal</button></div></form>`;
  document.body.appendChild(dlg); dlg.showModal();
  dlg.querySelector('[data-x]').onclick = () => dlg.remove();
  dlg.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    try { await onSubmit(Object.fromEntries(new FormData(e.target))); dlg.remove(); go(state.page); }
    catch (er) { dlg.querySelector('.err').textContent = er.message; }
  };
}
const opts = (arr, k = 'id', l = 'name') => arr.map(x => `<option value="${x[k]}">${esc(x[l])}</option>`).join('');

const ACTS = {
  'new-user': () => modal('Pengguna baru', `<label>Nama</label><input name="name" required><label>Username</label><input name="username" required>
    <label>Peran</label><select name="role"><option value="siswa">Siswa</option><option value="guru">Guru</option><option value="admin">Admin</option></select>
    <label>Sandi awal (min. 6)</label><input name="password" type="password" required>`, b => api('/users', 'POST', b)),
  'del-user': id => confirm('Hapus pengguna ini?') && api('/users/' + id, 'DELETE').then(() => go('users')),
  'new-year': () => modal('Tahun ajaran baru', '<label>Label (mis. 2026/2027)</label><input name="label" required>', b => api('/years', 'POST', b)),
  activate: id => api(`/years/${id}/activate`, 'POST').then(() => go('years')),
  'new-class': () => modal('Kelompok baru', `<label>Nama kelompok</label><input name="name" required>
    <label>Guru pengampu</label><select name="teacher_id"><option value="">—</option>${opts(state.users.filter(u => u.role === 'guru'))}</select>`, b => api('/classes', 'POST', b)),
  'del-class': id => confirm('Hapus kelompok ini?') && api('/classes/' + id, 'DELETE').then(() => go('classes')),
  'add-member': id => modal('Tambah siswa', `<label>Siswa</label><select name="user_id">${opts(state.users.filter(u => u.role === 'siswa'))}</select>`, b => api(`/classes/${id}/members`, 'POST', b)),
  'rm-member': (id, uid) => api(`/classes/${id}/members/${uid}`, 'DELETE').then(() => go('classes')),
  'new-ann': () => modal('Pengumuman baru', '<label>Judul</label><input name="title" required><label>Isi</label><textarea name="body" rows="4"></textarea>', b => api('/announcements', 'POST', b)),
  'del-ann': id => confirm('Hapus pengumuman ini?') && api('/announcements/' + id, 'DELETE').then(() => go(state.page))
};
function bind() {
  document.querySelectorAll('[data-act]').forEach(b => b.onclick = () =>
    Promise.resolve(ACTS[b.dataset.act](b.dataset.id, b.dataset.uid)).catch(e => alert(e.message)));
}

boot();
