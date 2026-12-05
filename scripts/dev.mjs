/**
 * `npm run dev` — menyalakan FRONTEND dan BACKEND sekaligus.
 *
 * 1. Menjalankan `npm install` di folder backend (cepat jika sudah terpasang).
 * 2. Menyalakan frontend (Vite, http://localhost:5173) dan backend
 *    (Express, http://localhost:4000) bersamaan, di satu terminal.
 *
 * Output diberi label [web] untuk frontend dan [api] untuk backend.
 * Tekan Ctrl + C sekali untuk menghentikan keduanya.
 *
 * Hanya frontend:  npm run dev:web
 * Hanya backend:   npm run dev:api
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backendDir = path.join(root, "backend");
const isWindows = process.platform === "win32";
const children = new Set();

const COLORS = { web: "\x1b[36m", api: "\x1b[32m", reset: "\x1b[0m" };

/** Menjalankan perintah dan menambahkan label di depan setiap baris output-nya. */
function run(label, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, FORCE_COLOR: "1" },
    shell: isWindows,
    stdio: ["inherit", "pipe", "pipe"],
  });
  children.add(child);

  const prefix = `${COLORS[label]}[${label}]${COLORS.reset} `;
  for (const stream of [child.stdout, child.stderr]) {
    let buffer = "";
    stream.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) process.stdout.write(prefix + line + "\n");
    });
    stream.on("end", () => buffer && process.stdout.write(prefix + buffer + "\n"));
  }

  return new Promise((resolve) => {
    child.on("exit", (code) => {
      children.delete(child);
      resolve(code ?? 0);
    });
    child.on("error", (err) => {
      process.stdout.write(`${prefix}Gagal menjalankan "${command}": ${err.message}\n`);
      children.delete(child);
      resolve(1);
    });
  });
}

function stopAll() {
  for (const child of children) child.kill("SIGINT");
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);

// Frontend langsung jalan
run("web", process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js")], root);

// Backend: pasang dependensi dulu, lalu jalankan
(async () => {
  const installCode = await run("api", "npm", ["install", "--no-audit", "--no-fund"], backendDir);
  if (installCode !== 0) {
    process.stdout.write(
      `${COLORS.api}[api]${COLORS.reset} npm install backend gagal. Coba manual: cd backend && npm install\n`
    );
    return;
  }
  const code = await run("api", "npm", ["run", "dev"], backendDir);
  if (code !== 0) {
    process.stdout.write(
      `${COLORS.api}[api]${COLORS.reset} Backend berhenti. Frontend tetap jalan. ` +
        `Perbaiki error di atas, lalu jalankan ulang: npm run dev\n`
    );
  }
})();
