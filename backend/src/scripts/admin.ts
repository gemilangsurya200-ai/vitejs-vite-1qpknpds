import path from "path";
import dotenv from "dotenv";
// Baca backend/.env, lalu .env di folder paling luar (tempat rahasia di StackBlitz)
dotenv.config({ path: [path.resolve(process.cwd(), ".env"), path.resolve(process.cwd(), "../.env")] });

import {
  ConflictError,
  MIN_PASSWORD_LENGTH,
  ValidationError,
  createAdmin,
  listAdmins,
  resetAdminPassword,
  runMigrations,
} from "../db";

/**
 * Kelola akun Dosen / Admin dari terminal (di folder backend):
 *
 *   npm run admin:add        tambah admin baru
 *   npm run admin:list       lihat daftar admin
 *   npm run admin:password   atur ulang kata sandi admin (mis. karena lupa)
 *
 * Hanya orang yang punya DATABASE_URL yang bisa menjalankan perintah ini.
 */

/* ───────── Membaca input dari terminal ───────── */

const stdin = process.stdin;
const isTTY = Boolean(stdin.isTTY && typeof stdin.setRawMode === "function");
const pendingLines: string[] = [];
let pipeBuffer = "";
let pipeEnded = false;
let waiting: ((line: string | null) => void) | null = null;

if (!isTTY) {
  // Input dari pipe/file (mis. saat diuji): baca per baris
  stdin.setEncoding("utf8");
  stdin.on("data", (chunk: string) => {
    pipeBuffer += chunk;
    const lines = pipeBuffer.split(/\r?\n/);
    pipeBuffer = lines.pop() ?? "";
    pendingLines.push(...lines);
    flush();
  });
  stdin.on("end", () => {
    if (pipeBuffer) pendingLines.push(pipeBuffer);
    pipeEnded = true;
    flush();
  });
}

function flush() {
  if (!waiting) return;
  if (pendingLines.length) {
    const resolve = waiting;
    waiting = null;
    resolve(pendingLines.shift()!);
  } else if (pipeEnded) {
    const resolve = waiting;
    waiting = null;
    resolve(null);
  }
}

/** Menanyakan sesuatu. hidden = true: ketikan tidak ditampilkan (untuk kata sandi). */
function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question);

  if (!isTTY) {
    return new Promise((resolve, reject) => {
      waiting = (line) => {
        if (hidden) process.stdout.write("\n");
        else process.stdout.write(`${line ?? ""}\n`);
        line === null ? reject(new Error("Input berakhir sebelum semua pertanyaan dijawab.")) : resolve(line);
      };
      flush();
    });
  }

  return new Promise((resolve) => {
    let value = "";
    stdin.setRawMode!(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          stdin.setRawMode!(false);
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          // Ctrl + C
          stdin.setRawMode!(false);
          process.stdout.write("\nDibatalkan.\n");
          process.exit(130);
        }
        if (char === "\u007f" || char === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            if (!hidden) process.stdout.write("\b \b");
          }
          continue;
        }
        if (char < " ") continue; // abaikan tombol kontrol lain
        value += char;
        if (!hidden) process.stdout.write(char);
      }
    };
    stdin.on("data", onData);
  });
}

async function askNewPassword(): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const password = await ask(`Kata sandi baru (min. ${MIN_PASSWORD_LENGTH} karakter, tidak tampil saat diketik): `, true);
    if (password.length < MIN_PASSWORD_LENGTH) {
      console.log(`  ✗ Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter. Coba lagi.\n`);
      continue;
    }
    const confirm = await ask("Ulangi kata sandi: ", true);
    if (confirm !== password) {
      console.log("  ✗ Kata sandi tidak sama. Coba lagi.\n");
      continue;
    }
    return password;
  }
  throw new ValidationError("Terlalu banyak percobaan. Jalankan ulang perintahnya.");
}

/* ───────── Perintah ───────── */

async function printAdmins() {
  const admins = await listAdmins();
  if (admins.length === 0) {
    console.log("Belum ada admin. Tambahkan dengan: npm run admin:add");
    return;
  }
  console.log(`\nDaftar admin (${admins.length}):\n`);
  const rows = admins.map((a) => ({
    username: a.username,
    nama: a.fullName,
    email: a.email ?? "-",
    status: a.isActive ? "aktif" : "nonaktif",
    "login terakhir": a.lastLoginAt
      ? new Date(a.lastLoginAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })
      : "belum pernah",
  }));
  const headers = Object.keys(rows[0]) as (keyof (typeof rows)[number])[];
  const widths = headers.map((h) => Math.max(h.length, ...rows.map((r) => String(r[h]).length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join("  ");
  console.log(line(headers as string[]));
  console.log(line(widths.map((w) => "-".repeat(w))));
  rows.forEach((r) => console.log(line(headers.map((h) => String(r[h])))));
  console.log("");
}

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;

/** Menanyakan username baru dan langsung memeriksanya (format & belum dipakai). */
async function askNewUsername(): Promise<string> {
  const taken = new Set((await listAdmins()).map((a) => a.username));
  for (let attempt = 0; attempt < 3; attempt++) {
    const username = (await ask("Username (3–32 karakter: huruf kecil, angka, titik, _ atau -): "))
      .trim()
      .toLowerCase();
    if (!USERNAME_RE.test(username)) {
      console.log("  ✗ Format username tidak valid (tanpa spasi). Coba lagi.\n");
      continue;
    }
    if (taken.has(username)) {
      console.log(`  ✗ Username "${username}" sudah dipakai. Coba yang lain.\n`);
      continue;
    }
    return username;
  }
  throw new ValidationError("Terlalu banyak percobaan. Jalankan ulang perintahnya.");
}

async function addAdmin() {
  console.log("\nTambah admin baru\n");
  const username = await askNewUsername();
  let fullName = "";
  while (!fullName) {
    fullName = (await ask("Nama lengkap: ")).trim();
    if (!fullName) console.log("  ✗ Nama lengkap wajib diisi.\n");
  }
  const email = await ask("Email (opsional, tekan Enter untuk lewati): ");
  const password = await askNewPassword();

  const admin = await createAdmin({ username, fullName, email: email || null, password });
  console.log(`\n✓ Admin "${admin.username}" (${admin.fullName}) berhasil dibuat.`);
  console.log("  Login di aplikasi lewat tombol \"Masuk sebagai Dosen / Admin\".\n");
}

async function changePassword() {
  await printAdmins();
  const username = await ask("Username admin yang kata sandinya mau diganti: ");
  const admins = await listAdmins();
  if (!admins.some((a) => a.username === username.trim().toLowerCase())) {
    throw new ValidationError(`Admin "${username}" tidak ditemukan.`);
  }
  const password = await askNewPassword();
  await resetAdminPassword(username, password);
  console.log(`\n✓ Kata sandi admin "${username.trim().toLowerCase()}" berhasil diganti.\n`);
}

const COMMANDS: Record<string, () => Promise<void>> = {
  add: addAdmin,
  list: printAdmins,
  password: changePassword,
};

async function main() {
  const command = process.argv[2];
  const run = COMMANDS[command];
  if (!run) {
    console.log("Perintah: npm run admin:add | npm run admin:list | npm run admin:password");
    process.exit(1);
  }
  await runMigrations(() => {});
  await run();
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    if (err instanceof ValidationError || err instanceof ConflictError) {
      console.error(`\n✗ ${err.message}\n`);
    } else {
      console.error("\n✗ Gagal:", err instanceof Error ? err.message : err, "\n");
    }
    process.exit(1);
  });
