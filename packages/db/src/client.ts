import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type Client } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { drizzle as drizzleRemote } from "drizzle-orm/libsql/web";
import * as schema from "./schema.ts";

type Columns = Array<{ name: string }>;

/**
 * Every step that brings a database, new or old, up to date. Each yielded string is SQL to run;
 * a PRAGMA table_info step gets its rows back. Written once so that the local file and the
 * hosted database cannot drift apart.
 */
function* schemaSteps(): Generator<string, void, Columns> {
  yield `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      phone TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_verifications (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS programmes (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      instrument TEXT NOT NULL,
      tier TEXT NOT NULL,
      title TEXT NOT NULL,
      overview TEXT NOT NULL,
      learning_objectives TEXT NOT NULL,
      duration TEXT NOT NULL,
      lesson_frequency TEXT NOT NULL,
      class_format TEXT NOT NULL,
      benefits TEXT NOT NULL,
      requirements TEXT NOT NULL,
      fee_ngn INTEGER NOT NULL,
      fee_usd INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id TEXT PRIMARY KEY,
      application_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      instrument_specialisation TEXT NOT NULL,
      qualifications TEXT NOT NULL,
      biography TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      programme_id TEXT NOT NULL REFERENCES programmes(id),
      instrument TEXT NOT NULL,
      tier TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      timezone TEXT NOT NULL,
      previous_experience TEXT NOT NULL,
      preferred_days TEXT NOT NULL,
      preferred_time TEXT NOT NULL,
      additional_info TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'NGN',
      amount INTEGER NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      enrolment_status TEXT NOT NULL DEFAULT 'awaiting_payment',
      assigned_teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      admin_notes TEXT NOT NULL DEFAULT '',
      schedule_status TEXT NOT NULL DEFAULT 'requested',
      proposed_days TEXT NOT NULL DEFAULT '',
      proposed_time TEXT NOT NULL DEFAULT '',
      schedule_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      specifications TEXT NOT NULL,
      images TEXT NOT NULL,
      price_ngn INTEGER NOT NULL,
      price_usd INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL,
      shipping_zone TEXT NOT NULL,
      shipping_fee INTEGER NOT NULL,
      subtotal INTEGER NOT NULL,
      total INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'NGN',
      items TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      order_status TEXT NOT NULL DEFAULT 'awaiting_payment',
      tracking_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'bachs',
      provider_checkout_id TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      customer_email TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      gateway_reference TEXT NOT NULL DEFAULT '',
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      event_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'bachs',
      event_type TEXT NOT NULL,
      payment_reference TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teacher_applications (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      instrument_specialisation TEXT NOT NULL,
      teaching_experience TEXT NOT NULL,
      educational_qualifications TEXT NOT NULL,
      music_certifications TEXT NOT NULL,
      biography TEXT NOT NULL,
      cv_url TEXT NOT NULL,
      cv_filename TEXT NOT NULL,
      portfolio_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted',
      interview_notes TEXT NOT NULL DEFAULT '',
      interview_decision TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_sessions (
      id TEXT PRIMARY KEY,
      registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      session_number INTEGER NOT NULL,
      week_number INTEGER NOT NULL,
      topic TEXT NOT NULL,
      scheduled_start TEXT NOT NULL,
      scheduled_end TEXT NOT NULL,
      allotted_minutes INTEGER NOT NULL DEFAULT 45,
      meet_url TEXT NOT NULL,
      meet_space_name TEXT NOT NULL DEFAULT '',
      meet_provider_mode TEXT NOT NULL DEFAULT 'unassigned',
      original_start TEXT NOT NULL DEFAULT '',
      requested_start TEXT NOT NULL DEFAULT '',
      move_note TEXT NOT NULL DEFAULT '',
      student_marked_done INTEGER NOT NULL DEFAULT 0,
      student_marked_at TEXT,
      meet_joined_at TEXT,
      meet_verified_minutes INTEGER,
      meet_verification_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lesson_sessions_reg
      ON lesson_sessions (registration_id, session_number);
  
    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      hits INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stored_files (
      path TEXT PRIMARY KEY,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL
    );
  `;

  // Additive changes for databases created by earlier versions
  const paymentCols = yield "PRAGMA table_info(payments)";
  if (!paymentCols.some((c) => c.name === "provider_checkout_id")) {
    yield "ALTER TABLE payments ADD COLUMN provider_checkout_id TEXT NOT NULL DEFAULT ''";
  }
  yield "CREATE INDEX IF NOT EXISTS idx_payments_provider_checkout_id ON payments (provider_checkout_id)";

  const userCols = yield "PRAGMA table_info(users)";
  if (!userCols.some((c) => c.name === "email_verified")) {
    yield "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0";
  }

  const regCols = yield "PRAGMA table_info(registrations)";
  if (!regCols.some((c) => c.name === "schedule_status")) {
    // Terms booked before approval existed keep their lessons
    yield `
      BEGIN;
      ALTER TABLE registrations ADD COLUMN schedule_status TEXT NOT NULL DEFAULT 'requested';
      ALTER TABLE registrations ADD COLUMN proposed_days TEXT NOT NULL DEFAULT '';
      ALTER TABLE registrations ADD COLUMN proposed_time TEXT NOT NULL DEFAULT '';
      ALTER TABLE registrations ADD COLUMN schedule_note TEXT NOT NULL DEFAULT '';
      UPDATE registrations SET schedule_status = 'approved'
      WHERE id IN (SELECT registration_id FROM lesson_sessions);
      COMMIT;
    `;
  }

  const lessonCols = yield "PRAGMA table_info(lesson_sessions)";
  for (const name of ["original_start", "requested_start", "move_note"]) {
    if (!lessonCols.some((c) => c.name === name)) {
      yield `ALTER TABLE lesson_sessions ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`;
    }
  }

  // Earlier versions stored invented Google Meet codes under this mode; none of them were real rooms.
  yield `
    UPDATE lesson_sessions
    SET meet_url = '', meet_space_name = '', meet_provider_mode = 'unassigned'
    WHERE meet_provider_mode = 'sandbox'
  `;
}

const isRead = (sql: string) => sql.startsWith("PRAGMA table_info");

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

export type SharedSoundzDb = ReturnType<typeof createDatabase>["db"];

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
