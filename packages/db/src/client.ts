import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type Client } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { drizzle as drizzleRemote } from "drizzle-orm/libsql/web";
import type { SharedSoundzDb } from "./index.ts";
import { isRead, schemaSteps, type Columns } from "./schema-steps.ts";
import * as schema from "./schema.ts";

function initSchema(sqlite: Database): void {
  sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  const steps = schemaSteps();
  let step = steps.next();
  while (!step.done) {
    const sql = step.value;
    if (isRead(sql)) step = steps.next(sqlite.query(sql).all() as Columns);
    else {
      sqlite.exec(sql);
      step = steps.next([]);
    }
  }
}

async function initRemoteSchema(client: Client): Promise<void> {
  const steps = schemaSteps();
  let step = steps.next();
  while (!step.done) {
    const sql = step.value;
    if (isRead(sql)) {
      const { rows } = await client.execute(sql);
      step = steps.next(rows.map((r) => ({ name: String(r.name) })));
    } else {
      await client.executeMultiple(sql);
      step = steps.next([]);
    }
  }
}

export function createDatabase(dbPath?: string) {
  const target = dbPath ?? process.env.DATABASE_PATH ?? "./data/shared-soundz.db";
  const resolved = target === ":memory:" ? ":memory:" : resolve(target);
  if (resolved !== ":memory:") {
    mkdirSync(dirname(resolved), { recursive: true });
  }
  const sqlite = new Database(resolved, { create: true });
  initSchema(sqlite);
  const db = drizzle(sqlite, { schema });
  return { db, sqlite, path: resolved };
}

/** Address and token of the hosted Turso database, or null to use a local file. */
export function remoteDatabaseConfig(
  env: Record<string, string | undefined> = process.env,
): { url: string; authToken?: string } | null {
  const url = env.TURSO_DATABASE_URL?.trim();
  if (!url) return null;
  const authToken = env.TURSO_AUTH_TOKEN?.trim();
  return authToken ? { url, authToken } : { url };
}

/** Connects to a hosted Turso database over HTTP, for hosts such as Vercel without a lasting disk. */
export function connectRemoteDatabase(config: { url: string; authToken?: string }) {
  const client = createClient(config);
  // Both drivers build the same queries. Only the local one can also run them without awaiting,
  // which no shared code relies on.
  const db = drizzleRemote(client, { schema }) as unknown as SharedSoundzDb;
  return { db, client, migrate: () => initRemoteSchema(client) };
}

/** Copies a hosted database into a local file, leaving out uploaded files. */
export async function copyRemoteDatabase(client: Client, target: string): Promise<void> {
  const sqlite = new Database(target, { create: true });
  try {
    const { rows: tables } = await client.execute(
      `SELECT name, sql FROM sqlite_master WHERE type = 'table'
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name <> 'stored_files'`,
    );
    for (const table of tables) sqlite.exec(String(table.sql));
    // One read transaction, so the copy is of a single moment
    const results = await client.batch(tables.map((table) => `SELECT * FROM "${table.name}"`), "read");
    sqlite.transaction(() => {
      results.forEach((result, i) => {
        if (result.columns.length === 0) return;
        const marks = result.columns.map(() => "?").join(", ");
        const insert = sqlite.prepare(`INSERT INTO "${tables[i]!.name}" VALUES (${marks})`);
        for (const row of result.rows) {
          insert.run(...result.columns.map((_, c) => row[c] as string | number | null));
        }
      });
    })();
  } finally {
    sqlite.close();
  }
}
