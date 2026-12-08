# Ruang Belajar PAUD KB SEPAKAT

LMS PAUD: HTML/JS statis + Vercel Functions (`api/index.js`) + Neon Postgres. Peran: admin, guru, siswa.

## Setup
1. Buat project di Neon, salin connection string.
2. Env var (Vercel / `.env`): `DATABASE_URL`, `JWT_SECRET` (lihat `.env.example`).
3. `npm i && npx vercel dev` (lokal) atau deploy ke Vercel.
4. Buka situs → buat Admin Utama (muncul otomatis saat DB kosong). Tabel dibuat otomatis.

## Deploy
Vercel project `kb-sepakat`; env: `DATABASE_URL`, `JWT_SECRET`.
