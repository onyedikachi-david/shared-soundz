import type { SharedSoundzDb } from "@shared-soundz/db";
import { dumpDurableDatabase, openDurableDatabase, type DurableStorage } from "@shared-soundz/db/durable";
import { buildApp } from "../app.ts";
import { createDatabaseStore } from "../services/uploads.ts";

let storage: DurableStorage | undefined;
let openDb: SharedSoundzDb | undefined;

/** Cloudflare hands over the database only once the server starts. */
export function openSite(durable: DurableStorage): SharedSoundzDb {
  storage = durable;
  openDb = openDurableDatabase(durable);
  return openDb;
}

// build.ts compiles these routes before the upload, because Cloudflare does not let a running
// server generate code. No database exists then, so the app is built around a stand-in that
// passes every call on to the real one.
const db = new Proxy({} as SharedSoundzDb, {
  get(_, key) {
    if (!openDb) throw new Error("The database is not open yet.");
    const value = Reflect.get(openDb, key, openDb);
    return typeof value === "function" ? value.bind(openDb) : value;
  },
});

export default buildApp(
  {
    db,
    files: createDatabaseStore(db),
    backup: async () => (storage ? { data: dumpDurableDatabase(storage), extension: "sql" } : null),
  },
  { production: true },
);
