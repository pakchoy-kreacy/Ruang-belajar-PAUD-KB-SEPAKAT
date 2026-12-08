const { neon } = require('@neondatabase/serverless');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { put, del } = require('@vercel/blob');
const { handleUpload } = require('@vercel/blob/client');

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
  await sql`CREATE TABLE IF NOT EXISTS attendance(
    date DATE NOT NULL, student_id INT REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('hadir','izin','sakit','alpa')), note TEXT NOT NULL DEFAULT '',
    by_id INT REFERENCES users(id) ON DELETE SET NULL, PRIMARY KEY(date, student_id))`;
  await sql`CREATE TABLE IF NOT EXISTS events(
    id SERIAL PRIMARY KEY, date DATE NOT NULL, time TEXT NOT NULL DEFAULT '', title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '', class_id INT REFERENCES classes(id) ON DELETE CASCADE,
    by_id INT REFERENCES users(id) ON DELETE SET NULL)`;
  await sql`CREATE TABLE IF NOT EXISTS progress(
    student_id INT REFERENCES users(id) ON DELETE CASCADE, year_id INT REFERENCES school_years(id) ON DELETE CASCADE,
    period TEXT NOT NULL, element TEXT NOT NULL, level TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
    by_id INT REFERENCES users(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(student_id, year_id, period, element))`;
  await sql`CREATE TABLE IF NOT EXISTS photos(
    id SERIAL PRIMARY KEY, url TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '',
    class_id INT REFERENCES classes(id) ON DELETE SET NULL, by_id INT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash TEXT`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_fails INT NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS lock_until BIGINT NOT NULL DEFAULT 0`;
  await sql`CREATE TABLE IF NOT EXISTS materials(
    id SERIAL PRIMARY KEY, class_id INT REFERENCES classes(id) ON DELETE CASCADE, title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL CHECK (kind IN ('file','video','link')),
    url TEXT NOT NULL, file_name TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL DEFAULT '',
    by_id INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS assignments(
    id SERIAL PRIMARY KEY, class_id INT REFERENCES classes(id) ON DELETE CASCADE, title TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '', due_date DATE, files JSONB NOT NULL DEFAULT '[]', link TEXT NOT NULL DEFAULT '',
    by_id INT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS submissions(
    id SERIAL PRIMARY KEY, assignment_id INT REFERENCES assignments(id) ON DELETE CASCADE,
    student_id INT REFERENCES users(id) ON DELETE CASCADE, note TEXT NOT NULL DEFAULT '', files JSONB NOT NULL DEFAULT '[]',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(), feedback TEXT NOT NULL DEFAULT '', stars INT NOT NULL DEFAULT 0,
    reviewed_at TIMESTAMPTZ, UNIQUE(assignment_id, student_id))`;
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

const ELEMENTS = ['Nilai Agama dan Budi Pekerti', 'Jati Diri', 'Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni'];
const LEVELS = ['', 'BB', 'MB', 'BSH', 'BSB'];
const PERIODS = ['Semester 1', 'Semester 2'];
const STATUSES = ['hadir', 'izin', 'sakit', 'alpa'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // WIB
async function activeYear() { const [y] = await sql`SELECT * FROM school_years WHERE active LIMIT 1`; return y || null; }
// Kelompok tahun aktif yang boleh diurus user (admin: semua, guru: miliknya)
async function myClassIds(u) {
  const y = await activeYear(); if (!y) return [];
  const rows = u.role === 'admin' ? await sql`SELECT id FROM classes WHERE year_id=${y.id}`
    : u.role === 'guru' ? await sql`SELECT id FROM classes WHERE year_id=${y.id} AND teacher_id=${u.id}`
    : await sql`SELECT c.id FROM classes c JOIN class_members m ON m.class_id=c.id WHERE c.year_id=${y.id} AND m.user_id=${u.id}`;
  return rows.map(r => r.id);
}
async function canTeachStudent(u, sid) {
  const ids = await myClassIds(u); if (!ids.length) return false;
  const [r] = await sql`SELECT 1 FROM class_members WHERE user_id=${sid} AND class_id = ANY(${ids})`;
  return !!r;
}
// File yang boleh diunggah langsung dari browser ke Vercel Blob
const UPLOAD_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp',
  'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm'];
const isBlobUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.endsWith('.blob.vercel-storage.com'); } catch { return false; } };
const isHttps = u => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
function cleanFiles(arr) {
  need(Array.isArray(arr || []), 'Data file tidak valid');
  return (arr || []).slice(0, 10).map(f => {
    need(f && isBlobUrl(f.url), 'File tidak valid');
    return { url: f.url, name: str(f.name).slice(0, 200), mime: str(f.mime).slice(0, 100), size: Number(f.size) || 0 };
  });
}
const delBlobs = urls => Promise.all(urls.filter(isBlobUrl).map(u => del(u).catch(e => console.error(e))));
const PIN_RE = /^\d{4,8}$/;

class HttpError extends Error { constructor(s, m) { super(m); this.status = s; } }
const need = (c, m = 'Data tidak valid') => { if (!c) throw new HttpError(400, m); };
const str = v => (typeof v === 'string' ? v.trim() : '');

function auth(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer /, '');
  try { return jwt.verify(t, SECRET); } catch { throw new HttpError(401, 'Belum masuk'); }
}
const only = (u, ...roles) => { if (!roles.includes(u.role)) throw new HttpError(403, 'Tidak diizinkan'); };
const token = u => jwt.sign({ id: u.id, role: u.role, name: u.name }, SECRET, { expiresIn: '7d' });

const DEFAULT_PIN = '12345';
async function createUser({ name, role }) {
  name = str(name);
  need(name && ['guru', 'siswa'].includes(role), 'Nama dan peran wajib diisi');
  // username internal saja (login pakai daftar nama + PIN)
  const username = `${role}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const hash = await bcrypt.hash(require('crypto').randomBytes(24).toString('hex'), 10);
  const [u] = await sql`INSERT INTO users(username,name,role,pass_hash) VALUES(${username},${name},${role},${hash}) RETURNING id,name,role`;
  return u;
}
const checkPin = (pin, hash) => hash ? bcrypt.compare(pin, hash) : Promise.resolve(pin === DEFAULT_PIN);

const routes = {
  'GET /login-options': async () => {
    const y = await activeYear();
    const guru = await sql`SELECT id,name FROM users WHERE role='guru' AND active ORDER BY name`;
    const siswa = await sql`SELECT u.id,u.name,c.name AS class_name FROM users u
      LEFT JOIN class_members m ON m.user_id=u.id AND m.class_id IN (SELECT id FROM classes WHERE year_id=${y ? y.id : 0})
      LEFT JOIN classes c ON c.id=m.class_id WHERE u.role='siswa' AND u.active ORDER BY c.name NULLS LAST,u.name`;
    return { guru, siswa };
  },
  'POST /login': async (_u, b) => {
    const role = b.as === 'guru' ? 'guru' : 'siswa', now = Date.now();
    const [u] = await sql`SELECT * FROM users WHERE id=${Number(b.id) || 0} AND role=${role} AND active`;
    need(u, 'Pilih nama dulu');
    if (Number(u.lock_until) > now) throw new HttpError(429, `Terlalu banyak salah PIN. Coba lagi ${Math.ceil((Number(u.lock_until) - now) / 60000)} menit lagi.`);
    const pin = String(b.pin || '');
    if (!PIN_RE.test(pin) || !(await checkPin(pin, u.pin_hash))) {
      const fails = u.pin_fails + 1;
      if (fails >= 5) await sql`UPDATE users SET pin_fails=0, lock_until=${now + 5 * 60000} WHERE id=${u.id}`;
      else await sql`UPDATE users SET pin_fails=${fails} WHERE id=${u.id}`;
      throw new HttpError(401, fails >= 5 ? 'PIN salah 5 kali. Dikunci 5 menit.' : `PIN salah. Sisa ${5 - fails} percobaan.`);
    }
    await sql`UPDATE users SET pin_fails=0 WHERE id=${u.id}`;
    return { token: token(u), user: { id: u.id, name: u.name, role: u.role }, mustChangePin: !u.pin_hash };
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
    return { token: token(u), user: u, mustChangePin: (await getSetting('pin_is_default')) === '1' };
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
  'PUT /me/pin': async (u, b) => {
    only(u, 'guru', 'siswa');
    const pin = String(b.pin || '');
    need(PIN_RE.test(pin), 'PIN harus 4-8 angka');
    need(pin !== DEFAULT_PIN, 'Jangan pakai PIN bawaan 12345');
    const [row] = await sql`SELECT pin_hash FROM users WHERE id=${u.id}`;
    if (b.old !== undefined) need(await checkPin(String(b.old), row.pin_hash), 'PIN lama salah');
    else need(!row.pin_hash, 'Masukkan PIN lama');
    await sql`UPDATE users SET pin_hash=${await bcrypt.hash(pin, 10)} WHERE id=${u.id}`;
    return { ok: true };
  },
  'PUT /settings/pin-first': async (u, b) => {
    // ganti PIN admin pertama kali (hanya saat masih bawaan)
    only(u, 'admin');
    need((await getSetting('pin_is_default')) === '1', 'PIN sudah pernah diganti');
    const pin = String(b.pin || '');
    need(PIN_RE.test(pin) && pin !== '12345' && pin !== '67890', 'PIN harus 4-8 angka dan bukan PIN bawaan');
    await setSetting('admin_pin', await bcrypt.hash(pin, 10));
    await setSetting('pin_is_default', '0');
    return { ok: true };
  },
  'PUT /users/:id/pin-reset': async (u, _b, p) => {
    only(u, 'admin');
    await sql`UPDATE users SET pin_hash=NULL, pin_fails=0, lock_until=0 WHERE id=${p.id} AND role<>'admin'`;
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
    const cls = await myClassIds(u);
    out.upcoming = await sql`SELECT id,date::text,time,title FROM events WHERE date >= ${today()}::date
      AND (class_id IS NULL OR class_id = ANY(${cls}) OR ${u.role === 'admin'}) ORDER BY date,time LIMIT 4`;
    if (u.role === 'guru' && cls.length) {
      out.attendanceToday = await sql`SELECT c.id,c.name,
        (SELECT count(*)::int FROM class_members m WHERE m.class_id=c.id) AS total,
        (SELECT count(*)::int FROM class_members m JOIN attendance a ON a.student_id=m.user_id AND a.date=${today()}::date WHERE m.class_id=c.id) AS filled
        FROM classes c WHERE c.id = ANY(${cls}) ORDER BY c.name`;
    }
    if (u.role === 'guru' && cls.length) {
      out.toReview = await sql`SELECT a.id,a.title,count(s.id)::int AS n FROM assignments a JOIN submissions s ON s.assignment_id=a.id AND s.reviewed_at IS NULL
        WHERE a.class_id = ANY(${cls}) GROUP BY a.id ORDER BY a.id DESC LIMIT 5`;
    }
    if (u.role === 'siswa') {
      out.todoTasks = await sql`SELECT a.id,a.title,a.due_date::text FROM assignments a LEFT JOIN submissions s ON s.assignment_id=a.id AND s.student_id=${u.id}
        WHERE a.class_id = ANY(${cls}) AND s.id IS NULL AND (a.due_date IS NULL OR a.due_date >= ${today()}::date) ORDER BY a.due_date NULLS LAST LIMIT 5`;
      const [a] = await sql`SELECT status FROM attendance WHERE student_id=${u.id} AND date=${today()}::date`;
      out.todayStatus = a ? a.status : null;
      out.photos = await sql`SELECT id,url,caption FROM photos WHERE class_id IS NULL OR class_id = ANY(${cls}) ORDER BY created_at DESC LIMIT 3`;
    }
    return out;
  },

  'GET /users': async u => {
    only(u, 'admin');
    const y = await activeYear();
    return sql`SELECT u.id,u.name,u.role,(u.pin_hash IS NULL) AS pin_default,c.name AS class_name FROM users u
      LEFT JOIN class_members m ON m.user_id=u.id AND m.class_id IN (SELECT id FROM classes WHERE year_id=${y ? y.id : 0})
      LEFT JOIN classes c ON c.id=m.class_id WHERE u.active ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'guru' THEN 1 ELSE 2 END, u.name`;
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
    only(u, 'admin', 'guru');
    const [year] = await sql`SELECT id FROM school_years WHERE active LIMIT 1`;
    if (!year) return [];
    const ids = await myClassIds(u);
    const rows = await sql`SELECT c.id,c.name,c.teacher_id,t.name AS teacher,
      COALESCE((SELECT json_agg(json_build_object('id',s.id,'name',s.name) ORDER BY s.name)
        FROM class_members m JOIN users s ON s.id=m.user_id WHERE m.class_id=c.id),'[]') AS members
      FROM classes c LEFT JOIN users t ON t.id=c.teacher_id WHERE c.id = ANY(${ids}) ORDER BY c.name`;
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
  },
// ---------- Presensi ----------
  'GET /attendance': async (u, _b, _p, q) => {
    only(u, 'admin', 'guru');
    const cid = Number(q.class_id), date = DATE_RE.test(q.date || '') ? q.date : today();
    need((await myClassIds(u)).includes(cid), 'Kelompok tidak ditemukan');
    const rows = await sql`SELECT s.id,s.name,a.status,a.note FROM class_members m JOIN users s ON s.id=m.user_id
      LEFT JOIN attendance a ON a.student_id=s.id AND a.date=${date}::date WHERE m.class_id=${cid} ORDER BY s.name`;
    return { date, students: rows };
  },
  'POST /attendance': async (u, b) => {
    only(u, 'admin', 'guru');
    const cid = Number(b.class_id), date = String(b.date || '');
    need(DATE_RE.test(date) && Array.isArray(b.items), 'Data presensi tidak valid');
    need((await myClassIds(u)).includes(cid), 'Kelompok tidak ditemukan');
    const members = new Set((await sql`SELECT user_id FROM class_members WHERE class_id=${cid}`).map(r => r.user_id));
    for (const it of b.items) {
      const sid = Number(it.student_id);
      if (!members.has(sid)) continue;
      if (!STATUSES.includes(it.status)) { await sql`DELETE FROM attendance WHERE date=${date}::date AND student_id=${sid}`; continue; }
      await sql`INSERT INTO attendance(date,student_id,status,note,by_id) VALUES(${date},${sid},${it.status},${str(it.note)},${u.id})
        ON CONFLICT (date,student_id) DO UPDATE SET status=EXCLUDED.status, note=EXCLUDED.note, by_id=EXCLUDED.by_id`;
    }
    return { ok: true };
  },
  'GET /my/attendance': async u => {
    only(u, 'siswa');
    const rows = await sql`SELECT date::text,status,note FROM attendance WHERE student_id=${u.id} ORDER BY date DESC LIMIT 60`;
    const [sum] = await sql`SELECT
      count(*) FILTER (WHERE status='hadir')::int AS hadir, count(*) FILTER (WHERE status='izin')::int AS izin,
      count(*) FILTER (WHERE status='sakit')::int AS sakit, count(*) FILTER (WHERE status='alpa')::int AS alpa
      FROM attendance WHERE student_id=${u.id} AND date >= date_trunc('month', ${today()}::date)`;
    return { rows, month: sum };
  },

  // ---------- Kalender ----------
  'GET /events': async (u, _b, _p, q) => {
    const m = /^\d{4}-\d{2}$/.test(q.month || '') ? q.month : today().slice(0, 7);
    const cls = await myClassIds(u);
    return sql`SELECT e.id,e.date::text,e.time,e.title,e.note,e.class_id,c.name AS class_name,e.by_id FROM events e
      LEFT JOIN classes c ON c.id=e.class_id
      WHERE to_char(e.date,'YYYY-MM')=${m} AND (e.class_id IS NULL OR e.class_id = ANY(${cls}) OR ${u.role === 'admin'})
      ORDER BY e.date,e.time`;
  },
  'POST /events': async (u, b) => {
    only(u, 'admin', 'guru');
    const title = str(b.title), date = String(b.date || ''), cid = b.class_id ? Number(b.class_id) : null;
    need(title && DATE_RE.test(date), 'Judul dan tanggal wajib diisi');
    if (cid) need((await myClassIds(u)).includes(cid), 'Kelompok tidak ditemukan');
    else need(u.role === 'admin', 'Guru hanya bisa membuat agenda untuk kelompoknya');
    const [e] = await sql`INSERT INTO events(date,time,title,note,class_id,by_id) VALUES(${date},${str(b.time)},${title},${str(b.note)},${cid},${u.id}) RETURNING id`;
    return e;
  },
  'DELETE /events/:id': async (u, _b, p) => {
    only(u, 'admin', 'guru');
    if (u.role === 'admin') await sql`DELETE FROM events WHERE id=${p.id}`;
    else await sql`DELETE FROM events WHERE id=${p.id} AND by_id=${u.id}`;
    return { ok: true };
  },

  // ---------- Perkembangan anak ----------
  'GET /progress': async (u, _b, _p, q) => {
    const sid = u.role === 'siswa' ? u.id : Number(q.student_id);
    if (u.role !== 'siswa') need(await canTeachStudent(u, sid), 'Anak tidak ditemukan di kelompok Anda');
    const y = await activeYear(); need(y, 'Tahun ajaran belum ditetapkan');
    const period = PERIODS.includes(q.period) ? q.period : PERIODS[0];
    const rows = await sql`SELECT element,level,note,updated_at FROM progress WHERE student_id=${sid} AND year_id=${y.id} AND period=${period}`;
    const [st] = await sql`SELECT name FROM users WHERE id=${sid}`;
    const [cl] = await sql`SELECT c.name, t.name AS teacher FROM class_members m JOIN classes c ON c.id=m.class_id
      LEFT JOIN users t ON t.id=c.teacher_id WHERE m.user_id=${sid} AND c.year_id=${y.id}`;
    return { student: st ? st.name : '', class: cl || null, year: y.label, period, periods: PERIODS, levels: LEVELS.slice(1), elements: ELEMENTS,
      items: ELEMENTS.map(e => rows.find(r => r.element === e) || { element: e, level: '', note: '' }) };
  },
  'PUT /progress': async (u, b) => {
    only(u, 'admin', 'guru');
    const sid = Number(b.student_id);
    need(await canTeachStudent(u, sid), 'Anak tidak ditemukan di kelompok Anda');
    need(PERIODS.includes(b.period) && Array.isArray(b.items), 'Data tidak valid');
    const y = await activeYear();
    for (const it of b.items) {
      if (!ELEMENTS.includes(it.element)) continue;
      const level = LEVELS.includes(it.level) ? it.level : '';
      await sql`INSERT INTO progress(student_id,year_id,period,element,level,note,by_id) VALUES(${sid},${y.id},${b.period},${it.element},${level},${str(it.note)},${u.id})
        ON CONFLICT (student_id,year_id,period,element) DO UPDATE SET level=EXCLUDED.level, note=EXCLUDED.note, by_id=EXCLUDED.by_id, updated_at=now()`;
    }
    return { ok: true };
  },

  // ---------- Unggah file langsung ke Blob (token sementara) ----------
  'POST /blob-upload': async (_u, b, _p, _q, req) => {
    return handleUpload({
      body: b, request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let u; try { u = jwt.verify(String(clientPayload || ''), SECRET); } catch { throw new HttpError(401, 'Belum masuk'); }
        const folder = pathname.split('/')[0];
        if (folder === 'kiriman') need(u.role === 'siswa', 'Tidak diizinkan');
        else need(['materi', 'tugas'].includes(folder) && ['admin', 'guru'].includes(u.role), 'Tidak diizinkan');
        return { allowedContentTypes: UPLOAD_TYPES, maximumSizeInBytes: 50 * 1024 * 1024, addRandomSuffix: true };
      }
    });
  },

  // ---------- Materi ----------
  'GET /materials': async u => {
    const cls = await myClassIds(u);
    return sql`SELECT m.*, c.name AS class_name, t.name AS author FROM materials m LEFT JOIN classes c ON c.id=m.class_id
      LEFT JOIN users t ON t.id=m.by_id WHERE m.class_id = ANY(${cls}) ORDER BY m.created_at DESC LIMIT 200`;
  },
  'POST /materials': async (u, b) => {
    only(u, 'admin', 'guru');
    const cid = Number(b.class_id), title = str(b.title), kind = b.kind, url = str(b.url);
    need((await myClassIds(u)).includes(cid), 'Pilih kelompok');
    need(title, 'Judul wajib diisi');
    need(['file', 'video', 'link'].includes(kind), 'Jenis materi tidak valid');
    need(kind === 'file' ? isBlobUrl(url) : isHttps(url), kind === 'file' ? 'File belum terunggah' : 'Tautan harus diawali https://');
    const [m] = await sql`INSERT INTO materials(class_id,title,description,kind,url,file_name,mime,by_id)
      VALUES(${cid},${title},${str(b.description)},${kind},${url},${str(b.file_name)},${str(b.mime)},${u.id}) RETURNING id`;
    return m;
  },
  'DELETE /materials/:id': async (u, _b, p) => {
    only(u, 'admin', 'guru');
    const [m] = u.role === 'admin' ? await sql`DELETE FROM materials WHERE id=${p.id} RETURNING url,kind`
      : await sql`DELETE FROM materials WHERE id=${p.id} AND by_id=${u.id} RETURNING url,kind`;
    need(m, 'Materi tidak ditemukan');
    if (m.kind === 'file') await delBlobs([m.url]);
    return { ok: true };
  },

  // ---------- Tugas ----------
  'GET /assignments': async u => {
    const cls = await myClassIds(u);
    if (u.role === 'siswa') {
      return sql`SELECT a.id,a.title,a.due_date::text,a.created_at,c.name AS class_name,s.submitted_at,s.stars,(s.reviewed_at IS NOT NULL) AS reviewed
        FROM assignments a JOIN classes c ON c.id=a.class_id LEFT JOIN submissions s ON s.assignment_id=a.id AND s.student_id=${u.id}
        WHERE a.class_id = ANY(${cls}) ORDER BY a.created_at DESC`;
    }
    return sql`SELECT a.id,a.title,a.due_date::text,a.created_at,c.name AS class_name,a.by_id,
      (SELECT count(*)::int FROM class_members m WHERE m.class_id=a.class_id) AS total,
      (SELECT count(*)::int FROM submissions s WHERE s.assignment_id=a.id) AS submitted,
      (SELECT count(*)::int FROM submissions s WHERE s.assignment_id=a.id AND s.reviewed_at IS NULL) AS to_review
      FROM assignments a JOIN classes c ON c.id=a.class_id WHERE a.class_id = ANY(${cls}) ORDER BY a.created_at DESC`;
  },
  'POST /assignments': async (u, b) => {
    only(u, 'admin', 'guru');
    const cid = Number(b.class_id), title = str(b.title), link = str(b.link);
    need((await myClassIds(u)).includes(cid), 'Pilih kelompok');
    need(title, 'Judul tugas wajib diisi');
    need(!b.due_date || DATE_RE.test(b.due_date), 'Tanggal tidak valid');
    need(!link || isHttps(link), 'Tautan harus diawali https://');
    const files = cleanFiles(b.files);
    const [a] = await sql`INSERT INTO assignments(class_id,title,instructions,due_date,files,link,by_id)
      VALUES(${cid},${title},${str(b.instructions)},${b.due_date || null},${JSON.stringify(files)},${link},${u.id}) RETURNING id`;
    return a;
  },
  'DELETE /assignments/:id': async (u, _b, p) => {
    only(u, 'admin', 'guru');
    const [a] = u.role === 'admin' ? await sql`SELECT * FROM assignments WHERE id=${p.id}` : await sql`SELECT * FROM assignments WHERE id=${p.id} AND by_id=${u.id}`;
    need(a, 'Tugas tidak ditemukan');
    const subs = await sql`SELECT files FROM submissions WHERE assignment_id=${a.id}`;
    await sql`DELETE FROM assignments WHERE id=${a.id}`;
    await delBlobs([...a.files, ...subs.flatMap(s => s.files)].map(f => f.url));
    return { ok: true };
  },
  'GET /assignments/:id': async (u, _b, p) => {
    const cls = await myClassIds(u);
    const [a] = await sql`SELECT a.*, a.due_date::text AS due_date, c.name AS class_name, t.name AS author FROM assignments a
      JOIN classes c ON c.id=a.class_id LEFT JOIN users t ON t.id=a.by_id WHERE a.id=${p.id} AND a.class_id = ANY(${cls})`;
    need(a, 'Tugas tidak ditemukan');
    if (u.role === 'siswa') {
      const [s] = await sql`SELECT * FROM submissions WHERE assignment_id=${a.id} AND student_id=${u.id}`;
      return { ...a, mine: s || null };
    }
    a.students = await sql`SELECT st.id AS student_id, st.name, s.id, s.note, s.files, s.submitted_at, s.feedback, s.stars, s.reviewed_at
      FROM class_members m JOIN users st ON st.id=m.user_id LEFT JOIN submissions s ON s.assignment_id=${a.id} AND s.student_id=st.id
      WHERE m.class_id=${a.class_id} ORDER BY (s.id IS NULL), st.name`;
    return a;
  },
  'PUT /assignments/:id/submission': async (u, b, p) => {
    only(u, 'siswa');
    const cls = await myClassIds(u);
    const [a] = await sql`SELECT id FROM assignments WHERE id=${p.id} AND class_id = ANY(${cls})`;
    need(a, 'Tugas tidak ditemukan');
    const files = cleanFiles(b.files), note = str(b.note);
    need(files.length || note, 'Lampirkan foto/video atau tulis catatan');
    const [old] = await sql`SELECT files FROM submissions WHERE assignment_id=${a.id} AND student_id=${u.id}`;
    await sql`INSERT INTO submissions(assignment_id,student_id,note,files) VALUES(${a.id},${u.id},${note},${JSON.stringify(files)})
      ON CONFLICT (assignment_id,student_id) DO UPDATE SET note=EXCLUDED.note, files=EXCLUDED.files, submitted_at=now()`;
    if (old) await delBlobs(old.files.map(f => f.url).filter(x => !files.some(f => f.url === x)));
    return { ok: true };
  },
  'PUT /submissions/:id/feedback': async (u, b, p) => {
    only(u, 'admin', 'guru');
    const [s] = await sql`SELECT s.id, s.student_id FROM submissions s WHERE s.id=${p.id}`;
    need(s && (await canTeachStudent(u, s.student_id)), 'Kiriman tidak ditemukan');
    const stars = Math.max(0, Math.min(3, Number(b.stars) || 0));
    await sql`UPDATE submissions SET feedback=${str(b.feedback)}, stars=${stars}, reviewed_at=now() WHERE id=${s.id}`;
    return { ok: true };
  },

  // ---------- Galeri ----------
  'GET /photos': async u => {
    const cls = await myClassIds(u);
    return sql`SELECT p.id,p.url,p.caption,p.created_at,p.by_id,c.name AS class_name FROM photos p LEFT JOIN classes c ON c.id=p.class_id
      WHERE p.class_id IS NULL OR p.class_id = ANY(${cls}) OR ${u.role === 'admin'} ORDER BY p.created_at DESC LIMIT 120`;
  },
  'POST /photos': async (u, b) => {
    only(u, 'admin', 'guru');
    need(process.env.BLOB_READ_WRITE_TOKEN, 'Penyimpanan foto belum diatur');
    const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(b.data || ''));
    need(m, 'Format foto tidak didukung');
    const buf = Buffer.from(m[2], 'base64');
    need(buf.length <= 3 * 1024 * 1024, 'Foto terlalu besar (maks. 3 MB)');
    const cid = b.class_id ? Number(b.class_id) : null;
    if (cid) need((await myClassIds(u)).includes(cid), 'Kelompok tidak ditemukan');
    const blob = await put(`galeri/${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`, buf, { access: 'public', contentType: 'image/' + m[1], addRandomSuffix: true });
    const [p] = await sql`INSERT INTO photos(url,caption,class_id,by_id) VALUES(${blob.url},${str(b.caption)},${cid},${u.id}) RETURNING id`;
    return p;
  },
  'DELETE /photos/:id': async (u, _b, p) => {
    only(u, 'admin', 'guru');
    const [ph] = u.role === 'admin' ? await sql`SELECT url FROM photos WHERE id=${p.id}` : await sql`SELECT url FROM photos WHERE id=${p.id} AND by_id=${u.id}`;
    need(ph, 'Foto tidak ditemukan');
    await sql`DELETE FROM photos WHERE id=${p.id}`;
    try { await del(ph.url); } catch (e) { console.error(e); }
    return { ok: true };
  }
};

const PUBLIC = new Set(['POST /blob-upload', 'GET /login-options', 'POST /login', 'POST /login-pin']);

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
    const query = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    const data = await routes[m.key](user, body || {}, m.params, query, req);
    res.status(200).json(data);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.status(status).json({ error: status === 500 ? 'Kesalahan server' : e.message });
  }
};
