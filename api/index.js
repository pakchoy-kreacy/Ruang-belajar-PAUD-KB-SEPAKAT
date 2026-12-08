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
  ready = true;
}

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
  need(username && name && ROLES.includes(role) && typeof password === 'string' && password.length >= 6,
    'Username, nama, peran, dan sandi (min. 6 karakter) wajib diisi');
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
  'GET /status': async () => {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM users`;
    return { needsSetup: n === 0 };
  },
  'POST /setup': async (_u, b) => {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM users`;
    if (n > 0) throw new HttpError(403, 'Setup sudah dilakukan');
    const u = await createUser({ ...b, role: 'admin' });
    return { token: token(u), user: u };
  },
  'POST /login': async (_u, b) => {
    const [u] = await sql`SELECT * FROM users WHERE username=${str(b.username).toLowerCase()} AND active`;
    if (!u || !(await bcrypt.compare(String(b.password || ''), u.pass_hash))) throw new HttpError(401, 'Username atau sandi salah');
    return { token: token(u), user: { id: u.id, username: u.username, name: u.name, role: u.role } };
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
    } else if (u.role === 'guru') {
      out.classes = await sql`SELECT c.id,c.name,
        (SELECT count(*)::int FROM class_members m WHERE m.class_id=c.id) AS jumlah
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

const PUBLIC = new Set(['GET /status', 'POST /setup', 'POST /login']);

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
