import { drizzle } from "drizzle-orm/durable-sqlite";
import type { SharedSoundzDb } from "./index.ts";
import { isRead, schemaSteps, type Columns } from "./schema-steps.ts";
import * as schema from "./schema.ts";

type SqlValue = string | number | null | ArrayBuffer;

/** The part of Cloudflare's Durable Object storage used here. */
export interface DurableStorage {
  sql: { exec(query: string): Iterable<Record<string, SqlValue>> };
  transactionSync<T>(work: () => T): T;
}

/** Opens the SQLite database built into a Cloudflare Durable Object. */
export function openDurableDatabase(storage: DurableStorage): SharedSoundzDb {
  storage.transactionSync(() => {
    const steps = schemaSteps();
    let step = steps.next();
    while (!step.done) {
      // Everything already runs in one transaction, and Cloudflare refuses these words in SQL
      const sql = step.value.replace(/\b(BEGIN|COMMIT);/g, "");
      const rows = [...storage.sql.exec(sql)];
      step = steps.next(isRead(sql) ? (rows as unknown as Columns) : []);
    }
  });
  return drizzle(storage as never, { schema }) as unknown as SharedSoundzDb;
}

const literal = (value: SqlValue) => {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  return `x'${Buffer.from(value).toString("hex")}'`;
};

/** The database as SQL text that any SQLite program can load. Leaves out uploaded files. */
export function dumpDurableDatabase(storage: DurableStorage): string {
  const lines = ["PRAGMA foreign_keys = OFF;", "BEGIN;"];
  const tables = storage.sql.exec(
    `SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
     AND name NOT LIKE '\\_%' ESCAPE '\\' AND name <> 'stored_files'`,
  );
  for (const { name, sql } of [...tables]) {
    lines.push(`${sql};`);
    for (const row of storage.sql.exec(`SELECT * FROM "${name}"`)) {
      lines.push(`INSERT INTO "${name}" VALUES (${Object.values(row).map(literal).join(", ")});`);
    }
  }
  return [...lines, "COMMIT;", ""].join("\n");
}
