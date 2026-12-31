import { sql, type InferInsertModel } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import type { SharedSoundzDb } from "./index.ts";

/**
 * Inserts many rows in one statement, so either all are saved or none, and skips rows that already
 * exist. The values are escaped into the SQL because Cloudflare allows only 100 bound values.
 */
export async function insertAll<T extends SQLiteTable>(
  db: SharedSoundzDb,
  table: T,
  rows: Array<InferInsertModel<T>>,
): Promise<void> {
  if (rows.length === 0) return;
  const query = db.insert(table).values(rows as never).onConflictDoNothing();
  await db.run(sql`${query.getSQL()}`.inlineParams());
}
