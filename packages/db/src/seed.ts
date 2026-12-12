/**
 * Demo seeding is an unsupported follow-up for the Postgres refactor.
 *
 * The deterministic demo data now depends on Supabase Auth users, which this
 * package must not create. The development project is already populated; a
 * Postgres-aware seed belongs in a task that can create auth users through the
 * service role or the Supabase CLI.
 */
export interface SeedSummary {
  products: number;
  suppliers: number;
  lots: number;
  movements: number;
}

export function seedDatabase(): SeedSummary {
  throw new Error(
    "Postgres demo seeding is not implemented yet. The Supabase development project is already populated.",
  );
}
