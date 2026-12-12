import { resetDatabase } from "./index";
import { seedDatabase } from "./seed";

resetDatabase();
seedDatabase();
console.log("database reset and seeded");
