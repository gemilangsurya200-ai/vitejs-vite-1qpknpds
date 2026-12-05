# vitejs-vite-1qpknpds

[Edit in StackBlitz next generation editor ⚡️](https://stackblitz.com/~/github.com/gemilangsurya200-ai/vitejs-vite-1qpknpds)

## Deploy ke Vercel

Hubungkan root repository sebagai satu project Vercel. `api/index.ts` menjalankan
Express backend sebagai serverless function; frontend tetap memakai `VITE_API_URL=/api`.
Region function dikonfigurasi ke `sin1`.

Isi environment variables berikut di **Vercel Project Settings → Environment
Variables** (jangan simpan kredensial di repository):

```text
NODE_ENV=production
DATABASE_URL=<connection string Neon; masukkan sebagai secret di Vercel>
AUTH_TOKEN_SECRET=<secret acak minimal 32 karakter>
ADMIN_TOKEN=<token admin yang kuat dan acak>
ADMIN_USER=<username admin pertama>
ADMIN_PASS=<password admin pertama, minimal 8 karakter>
ADMIN_NAME=<nama admin pertama>
TRUST_PROXY=1
CORS_ORIGIN=<origin tambahan dipisahkan koma; tidak diperlukan untuk same-origin>
```

`CORS_ORIGIN` tetap mendukung beberapa origin untuk development atau client
cross-origin. Untuk deployment satu-origin, backend mengizinkan origin deployment
itu sendiri. Migrasi database dan pembuatan admin pertama berjalan saat instance
pertama menerima request.

### Impor data JSON lama

Jika `backend/data/db.json` berisi data lama, isi `DATABASE_URL` lalu jalankan
sekali dari direktori `backend`:

```sh
npm run db:import-json
```

Impor mencatat sumbernya di database agar pemanggilan ulang aman. Submission lama
tetap tanpa pemilik (`user_id = NULL`) kecuali `userId`-nya cocok dengan ID pengguna
yang sudah ada. Impor tidak dijalankan otomatis oleh function Vercel.