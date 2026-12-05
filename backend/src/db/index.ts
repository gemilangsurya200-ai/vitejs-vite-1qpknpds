import { runMigrations } from "./migrations";
import { seedDefaultAdmin } from "./seed";

/** Menjalankan migrasi + membuat admin pertama. Panggil sekali sebelum server menerima request. */
export async function setupDatabase(): Promise<void> {
  await runMigrations();
  await seedDefaultAdmin();
}

export { runMigrations } from "./migrations";
export * from "./users.repo";
export * from "./admins.repo";
export * from "./assessments.repo";
export { ConflictError, ValidationError, MIN_PASSWORD_LENGTH } from "./password";
