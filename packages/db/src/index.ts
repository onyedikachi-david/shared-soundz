import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import type * as schema from "./schema.ts";

// Nothing exported here may load a database driver: this also runs on Cloudflare, without Bun.
// Drivers live in ./client.ts (a file, or Turso) and ./durable.ts (Cloudflare).
export type SharedSoundzDb = BunSQLiteDatabase<typeof schema>;
export * from "./insert-all.ts";
export * from "./passwords.ts";
export * from "./schema.ts";
export * from "./seed.ts";
