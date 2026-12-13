import { expect, it } from "vitest";
import { resetDb, sql } from "./helpers/test-db";

it("provisions the disposable Postgres schema and default organization", async () => {
  await resetDb();
  const rows = await sql<{ id: string; slug: string }>("SELECT id, slug FROM organizations");
  expect(rows).toEqual([{ id: "org-jaro", slug: "jaro-green-stall" }]);
});
