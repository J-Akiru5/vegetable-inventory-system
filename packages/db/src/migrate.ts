import { getDb, migrate } from "./index";

migrate();
const row = getDb().prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
console.log(`migrated; ${row.n} products`);
