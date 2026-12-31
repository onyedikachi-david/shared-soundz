import { createDatabase } from "./client.ts";
import { seedDatabase } from "./seed.ts";

const { db } = createDatabase();
await seedDatabase(db, {
  production: process.env.NODE_ENV === "production",
  adminPassword: process.env.ADMIN_PASSWORD,
});
console.log("Shared Soundz database seeded successfully.");
