import { ensureSchema } from "./test-db";

export default async function setup(): Promise<void> {
  await ensureSchema();
}
