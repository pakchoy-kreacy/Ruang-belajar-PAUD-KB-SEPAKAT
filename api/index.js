const { neon } = require('@neondatabase/serverless');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const sql = neon(process.env.DATABASE_URL);
const SECRET = process.env.JWT_SECRET;
const ROLES = ['admin', 'guru', 'siswa'];
let ready = false;

async function ensureSchema() {
  if (ready) return;
  await sql`CREATE TABLE IF NOT EXISTS users(
    id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','guru','siswa')),
    pass_hash TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS school_years(
    id SERIAL PRIMARY KEY, label TEXT UNIQUE NOT NULL, active BOOLEAN NOT NULL DEFAULT false)`;
  await sql`CREATE TABLE IF NOT EXISTS classes(
    id SERIAL PRIMARY KEY, name TEXT NOT NULL,
    year_id INT REFERENCES school_years(id) ON DELETE CASCADE,
    teacher_id INT REFERENCES users(id) ON DELETE SET NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS class_members(
    class_id INT REFERENCES classes(id) ON DELETE CASCADE,
    user_id INT REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY(class_id, user_id))`;
  await sql`CREATE TABLE IF NOT EXISTS announcements(
    id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '',
    author_id INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`;
  const [has] = await sql`SELECT 1 FROM settings WHERE key='admin_pin'`;
  if (!has) {
    await sql`INSERT INTO settings(key,value) VALUES
      ('admin_pin',${await bcrypt.hash('12345', 10)}),
      ('admin_pin_backup',${await bcrypt.hash('67890', 10)}),
      ('pin_is_default','1'),('pin_fails','0'),('pin_lock_until','0')
      ON CONFLICT (key) DO NOTHING`;
  }
  ready = true;
}

async function getSetting(k) { const [r] = await sql`SELECT value FROM settings WHERE key=${k}`; return r ? r.value : null; }
async function setSetting(k, v) {
  await sql`INSERT INTO settings(key,value) VALUES(${k},${String(v)}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
}
async function adminUser() {
  let [u] = await sql`SELECT id,username,name,role FROM users WHERE role='admin' AND active ORDER BY id LIMIT 1`;
  if (!u) {
    const hash = await bcrypt.hash(require('crypto').randomBytes(24).toString('hex'), 10);
    [u] = await sql`INSERT INTO users(username,name,role,pass_hash) VALUES('admin','Admin Utama','admin',${hash})
      ON CONFLICT (username) DO UPDATE SET role='admin', active=true RETURNING id,username,name,role`;
  }
  return u;
}
const PIN_RE = /^\d{4,8}$/;

class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
const need = (c, m = 'Data tidak valid') => { if (!c) throw new HttpError(400, m); };
const str = v => (typeof v === 'string' ? v.trim() : '');

function auth(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  try { return jwt.verify(t, SECRET); } catch { throw new HttpError(401, 'Belum masuk'); }
}
const only = (u, ...roles) => { if (!roles.includes(u.role)) throw new HttpError(403, 'Tidak diizinkan'); };
const token = u => jwt.sign({ id: u.id, role: u.role, name: u.name, username: u.username }, SECRET, { expiresIn: '7d' });

async function createUser({ username, name, role, password }) {
  username = str(username).toLowerCase(); name = str(name);
  need(username && name && ROLES.includes(role) && typeof password === 'string' && password.length >= 4,
    'Username, nama, peran, dan sandi (min. 4 karakter) wajib diisi');
  const hash = await bcrypt.hash(password, 10);
  try {
    const [u] = await sql`INSERT INTO users(username,name,role,pass_hash) VALUES(${username},${name},${role},${hash})
      RETURNING id,username,name,role`;
    return u;
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Username sudah dipakai');
    throw e;
  }
}

const routes = {
  'POST /login': async (_u, b) => {
    const roles = b.as === 'siswa' ? ['siswa'] : ['guru', 'admin'];
    const [u] = await sql`SELECT * FROM users WHERE username=${str(b.username).toLowerCase()} AND active`;
    if (!u || !roles.includes(u.role) || !(await bcrypt.compare(String(b.password || ''), u.pass_hash)))
      throw new HttpError(401, 'Username atau sandi salah');
    return { token: token(u), user: { id: u.id, username: u.username, name: u.name, role: u.role } };
  },
  'POST /login-pin': async (_u, b) => {
    const now = Date.now(), lock = Number(await getSetting('pin_lock_until'));
    if (lock > now) throw new HttpError(429, `Terlalu banyak percobaan. Coba lagi ${Math.ceil((lock - now) / 60000)} menit lagi.`);
    const pin = String(b.pin || '');
    const ok = PIN_RE.test(pin) && ((await bcrypt.compare(pin, await getSetting('admin_pin'))) ||
      (await bcrypt.compare(pin, await getSetting('admin_pin_backup'))));
    if (!ok) {
      const fails = Number(await getSetting('pin_fails')) + 1;
      if (fails >= 5) { await setSetting('pin_lock_until', now + 5 * 60000); await setSetting('pin_fails', 0); }
      else await setSetting('pin_fails', fails);
      throw new HttpError(401, fails >= 5 ? 'PIN salah 5 kali. Dikunci 5 menit.' : `PIN salah. Sisa ${5 - fails} percobaan.`);
    }
    await setSetting('pin_fails', 0);
    const u = await adminUser();
    return { token: token(u), user: u };
  },

  'PUT /settings/pin': async (u, b) => {
    only(u, 'admin');
    const pin = String(b.pin || ''), backup = String(b.backup || '');
    need(PIN_RE.test(pin) && PIN_RE.test(backup), 'PIN harus 4-8 angka');
    need(pin !== backup, 'PIN utama dan cadangan harus berbeda');
    await setSetting('admin_pin', await bcrypt.hash(pin, 10));
    await setSetting('admin_pin_backup', await bcrypt.hash(backup, 10));
    await setSetting('pin_is_default', '0');
    return { ok: true };
  },
  'PUT /me/password': async (u, b) => {
    const [row] = await sql`SELECT pass_hash FROM users WHERE id=${u.id}`;
    need(row && (await bcrypt.compare(String(b.old || ''), row.pass_hash)), 'Sandi lama salah');
    need(typeof b.password === 'string' && b.password.length >= 4, 'Sandi baru min. 4 karakter');
    await sql`UPDATE users SET pass_hash=${await bcrypt.hash(b.password, 10)} WHERE id=${u.id}`;
    return { ok: true };
  },
  'PUT /users/:id/password': async (u, b, p) => {
    only(u, 'admin');
    need(typeof b.password === 'string' && b.password.length >= 4, 'Sandi min. 4 karakter');
    await sql`UPDATE users SET pass_hash=${await bcrypt.hash(b.password, 10)} WHERE id=${p.id}`;
    return { ok: true };
  },

  'GET /dashboard': async u => {
    const [year] = await sql`SELECT * FROM school_years WHERE active LIMIT 1`;
    const announcements = await sql`SELECT a.id,a.title,a.body,a.created_at,u.name AS author
      FROM announcements a LEFT JOIN users u ON u.id=a.author_id ORDER BY a.created_at DESC LIMIT 20`;
    const out = { role: u.role, year: year || null, announcements };
    if (u.role === 'admin') {
      const [s] = await sql`SELECT
        (SELECT count(*)::int FROM users WHERE role='siswa' AND active) AS siswa,
        (SELECT count(*)::int FROM users WHERE role='guru' AND active) AS guru,
        (SELECT count(*)::int FROM classes WHERE year_id=${year ? year.id : 0}) AS kelas,
        (SELECT count(*)::int FROM users WHERE role='siswa' AND active AND id NOT IN (
           SELECT m.user_id FROM class_members m JOIN classes c ON c.id=m.class_id WHERE c.year_id=${year ? year.id : 0})) AS belum_dibagi`;
      out.stats = s;
      out.pinDefault = (await getSetting('pin_is_default')) === '1';
    } else if (u.role === 'guru') {
      out.classes = await sql`SELECT c.id,c.name,
        COALESCE((SELECT json_agg(s.name ORDER BY s.name) FROM class_members m JOIN users s ON s.id=m.user_id WHERE m.class_id=c.id),'[]') AS members
        FROM classes c WHERE c.teacher_id=${u.id} AND c.year_id=${year ? year.id : 0} ORDER BY c.name`;
    } else {
      out.classes = await sql`SELECT c.id,c.name,t.name AS teacher FROM class_members m
        JOIN classes c ON c.id=m.class_id LEFT JOIN users t ON t.id=c.teacher_id
        WHERE m.user_id=${u.id} AND c.year_id=${year ? year.id : 0}`;
    }
    return out;
  },

  'GET /users': async u => {
    only(u, 'admin');
    return sql`SELECT id,username,name,role,active FROM users ORDER BY role,name`;
  },
  'POST /users': async (u, b) => { only(u, 'admin'); return createUser(b); },
  'DELETE /users/:id': async (u, _b, p) => {
    only(u, 'admin');
    need(Number(p.id) !== u.id, 'Tidak bisa menghapus akun sendiri');
    await sql`DELETE FROM users WHERE id=${p.id}`; return { ok: true };
  },

  'GET /years': async u => { only(u, 'admin'); return sql`SELECT * FROM school_years ORDER BY label DESC`; },
  'POST /years': async (u, b) => {
    only(u, 'admin'); const label = str(b.label); need(label, 'Label wajib diisi');
    try { const [y] = await sql`INSERT INTO school_years(label) VALUES(${label}) RETURNING *`; return y; }
    catch (e) { if (e.code === '23505') throw new HttpError(409, 'Tahun ajaran sudah ada'); throw e; }
  },
  'POST /years/:id/activate': async (u, _b, p) => {
    only(u, 'admin');
    await sql`UPDATE school_years SET active=(id=${p.id})`; return { ok: true };
  },

  'GET /classes': async u => {
    only(u, 'admin');
    const [year] = await sql`SELECT id FROM school_years WHERE active LIMIT 1`;
    if (!year) return [];
    const rows = await sql`SELECT c.id,c.name,c.teacher_id,t.name AS teacher,
      COALESCE((SELECT json_agg(json_build_object('id',s.id,'name',s.name) ORDER BY s.name)
        FROM class_members m JOIN users s ON s.id=m.user_id WHERE m.class_id=c.id),'[]') AS members
      FROM classes c LEFT JOIN users t ON t.id=c.teacher_id WHERE c.year_id=${year.id} ORDER BY c.name`;
    return rows;
  },
  'POST /classes': async (u, b) => {
    only(u, 'admin'); const name = str(b.name); need(name, 'Nama kelompok wajib diisi');
    const [year] = await sql`SELECT id FROM school_years WHERE active LIMIT 1`;
    need(year, 'Tetapkan tahun ajaran aktif dulu');
    const teacher = b.teacher_id ? Number(b.teacher_id) : null;
    const [c] = await sql`INSERT INTO classes(name,year_id,teacher_id) VALUES(${name},${year.id},${teacher}) RETURNING *`;
    return c;
  },
  'DELETE /classes/:id': async (u, _b, p) => { only(u, 'admin'); await sql`DELETE FROM classes WHERE id=${p.id}`; return { ok: true }; },
  'POST /classes/:id/members': async (u, b, p) => {
    only(u, 'admin');
    const [year] = await sql`SELECT id FROM school_years WHERE active LIMIT 1`;
    // satu siswa hanya satu kelompok per tahun ajaran
    await sql`DELETE FROM class_members WHERE user_id=${b.user_id} AND class_id IN (SELECT id FROM classes WHERE year_id=${year.id})`;
    await sql`INSERT INTO class_members(class_id,user_id) VALUES(${p.id},${b.user_id})`;
    return { ok: true };
  },
  'DELETE /classes/:id/members/:uid': async (u, _b, p) => {
    only(u, 'admin'); await sql`DELETE FROM class_members WHERE class_id=${p.id} AND user_id=${p.uid}`; return { ok: true };
  },

  'POST /announcements': async (u, b) => {
    only(u, 'admin', 'guru'); const title = str(b.title); need(title, 'Judul wajib diisi');
    const [a] = await sql`INSERT INTO announcements(title,body,author_id) VALUES(${title},${str(b.body)},${u.id}) RETURNING *`;
    return a;
  },
  'DELETE /announcements/:id': async (u, _b, p) => {
    only(u, 'admin', 'guru');
    if (u.role === 'admin') await sql`DELETE FROM announcements WHERE id=${p.id}`;
    else await sql`DELETE FROM announcements WHERE id=${p.id} AND author_id=${u.id}`;
    return { ok: true };
  }
};

const PUBLIC = new Set(['POST /login', 'POST /login-pin']);

function match(method, path) {
  for (const key of Object.keys(routes)) {
    const [m, pat] = key.split(' ');
    if (m !== method) continue;
    const names = [];
    const re = new RegExp('^' + pat.replace(/:(\w+)/g, (_, n) => (names.push(n), '([^/]+)')) + '$');
    const r = re.exec(path);
    if (r) return { key, params: Object.fromEntries(names.map((n, i) => [n, r[i + 1]])) };
  }
  return null;
}

module.exports = async (req, res) => {
  try {
    if (!process.env.DATABASE_URL || !SECRET) throw new HttpError(500, 'DATABASE_URL / JWT_SECRET belum diatur');
    await ensureSchema();
    const path = new URL(req.url, 'http://x').pathname.replace(/^\/api/, '') || '/';
    const m = match(req.method, path);
    if (!m) throw new HttpError(404, 'Tidak ditemukan');
    const user = PUBLIC.has(m.key) ? null : auth(req);
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const data = await routes[m.key](user, body || {}, m.params);
    res.status(200).json(data);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.status(status).json({ error: status === 500 ? 'Kesalahan server' : e.message });
  }
};
