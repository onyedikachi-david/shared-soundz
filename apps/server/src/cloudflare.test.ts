import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { emailLogs, faqs, hashPassword, insertAll, passwordMatches, seedDatabase } from "@shared-soundz/db";
import { createDatabase } from "@shared-soundz/db/client";
import { dumpDurableDatabase, openDurableDatabase, type DurableStorage } from "@shared-soundz/db/durable";
import { sendAndLogEmail } from "./services/email.ts";

/** Bun's SQLite behind the calls that Cloudflare offers. */
function fakeStorage(sqlite: Database): DurableStorage {
  return {
    sql: {
      exec(query) {
        if (/\b(BEGIN|COMMIT)\b/.test(query)) throw new Error("Cloudflare refuses transactions in SQL");
        if (/^\s*(SELECT|PRAGMA)/.test(query)) return sqlite.query(query).all() as never;
        sqlite.exec(query);
        return [];
      },
    },
    transactionSync: (work) => sqlite.transaction(work)(),
  };
}

describe("Cloudflare", () => {
  test("creates, updates and copies the database", async () => {
    const sqlite = new Database(":memory:");
    const storage = fakeStorage(sqlite);
    openDurableDatabase(storage);
    await seedDatabase(drizzle(sqlite) as never, { production: false });
    // As left by a version from before lesson times were approved
    for (const column of ["schedule_status", "proposed_days", "proposed_time", "schedule_note"]) {
      sqlite.exec(`ALTER TABLE registrations DROP COLUMN ${column}`);
    }
    openDurableDatabase(storage);

    const copy = new Database(":memory:");
    copy.exec(dumpDurableDatabase(storage));
    for (const table of ["users", "programmes", "products", "faqs", "site_settings"]) {
      const all = `SELECT * FROM ${table}`;
      expect(copy.query(all).all()).toEqual(sqlite.query(all).all());
    }
    expect(copy.query("SELECT schedule_status FROM registrations").all()).toEqual([]);
  });

  test("bulk inserts keep awkward text intact", async () => {
    const { db } = createDatabase(":memory:");
    const answer = `It's "quoted"; DROP TABLE faqs; -- ? $1 \\ \n ₦5,000`;
    const row = { id: "f1", category: "A", question: "Q", answer, active: false, updatedAt: "now" };
    await insertAll(db, faqs, [row, { ...row, id: "f2" }]);
    await insertAll(db, faqs, [{ ...row, answer: "changed" }]);
    const rows = await db.select().from(faqs);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ answer, active: false });
  });
});

test("accepts new and older password hashes, and nothing else", async () => {
  const hash = await hashPassword("correct horse");
  expect(await passwordMatches("correct horse", hash)).toBe(true);
  expect(await passwordMatches("wrong horse", hash)).toBe(false);
  expect(await passwordMatches("old", await Bun.password.hash("old"))).toBe(true);
  for (const bad of ["", "!locked", "scrypt$1$1$1$$", "scrypt$32768$8$3$AAAA$"]) {
    expect(await passwordMatches("", bad)).toBe(false);
  }
});

describe("Brevo email", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.SMTP_FROM;
  });

  test("sends over HTTPS and records failures", async () => {
    process.env.BREVO_API_KEY = "test-key";
    process.env.SMTP_FROM = '"Shared Soundz" <hello@example.com>';
    const { db } = createDatabase(":memory:");
    const requests: Array<{ url: string; body: unknown }> = [];
    let reply = () => new Response("{}", { status: 201 });
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init.body)) });
      return reply();
    }) as never;
    const email = { recipient: "ada@example.com", subject: "Hi", body: "Text", kind: "lesson_moved" as const };

    expect(await sendAndLogEmail(db, email)).toEqual({ status: "sent" });
    expect(requests[0]).toEqual({
      url: "https://api.brevo.com/v3/smtp/email",
      body: {
        sender: { name: "Shared Soundz", email: "hello@example.com" },
        to: [{ email: "ada@example.com" }],
        subject: "Hi",
        textContent: "Text",
      },
    });

    reply = () => new Response("bad key", { status: 401 });
    expect(await sendAndLogEmail(db, email)).toEqual({ status: "failed" });
    const [failed] = await db.select().from(emailLogs).where(eq(emailLogs.status, "failed"));
    expect(failed?.error).toContain("bad key");
  });
});
