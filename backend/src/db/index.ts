import { runMigrations } from "./migrations";
import { seedDefaultAdmin } from "./seed";

let setupPromise: Promise<void> | undefined;

/** Menjalankan migrasi + membuat admin pertama sekali per instance. */
export async function setupDatabase(): Promise<void> {
  if (!setupPromise) {
    setupPromise = (async () => {
      await runMigrations();
      await seedDefaultAdmin();
    })().catch((error: unknown) => {
      setupPromise = undefined;
      throw error;
    });
  }
  await setupPromise;
}

export { runMigrations } from "./migrations";
export * from "./questions.repo";
export * from "./assessments.repo";
export * from "./users.repo";
export * from "./admins.repo";
export { ConflictError, ValidationError, MIN_PASSWORD_LENGTH } from "./password";
