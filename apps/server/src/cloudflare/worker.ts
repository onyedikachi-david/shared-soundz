import { seedDatabase, type SharedSoundzDb } from "@shared-soundz/db";
import { dumpDurableDatabase, openDurableDatabase, type DurableStorage } from "@shared-soundz/db/durable";
import { CloudflareAdapter } from "elysia/adapter/cloudflare-worker";
import { buildApp } from "../app.ts";
import { checkProductionConfig } from "../services/startup.ts";
import { createDatabaseStore } from "../services/uploads.ts";

interface Env {
  SITE: {
    idFromName(name: string): unknown;
    get(id: unknown, options?: { locationHint?: string }): { fetch(request: Request): Promise<Response> };
  };
}

let storage: DurableStorage | undefined;
let openDb: SharedSoundzDb | undefined;

// Elysia compiles its routes, which Cloudflare only allows while the script loads. The database
// opens later, so the app is built around a stand-in that passes every call on to it.
const db = new Proxy({} as SharedSoundzDb, {
  get(_, key) {
    if (!openDb) throw new Error("The database is not open yet.");
    const value = Reflect.get(openDb, key, openDb);
    return typeof value === "function" ? value.bind(openDb) : value;
  },
});
const app = buildApp(
  {
    db,
    files: createDatabaseStore(db),
    backup: async () => storage ? { data: dumpDurableDatabase(storage), extension: "sql" } : null,
  },
  { production: true, adapter: CloudflareAdapter },
).compile();

/** The one server behind the site. Cloudflare keeps its SQLite database when it sleeps. */
export class Site {
  constructor(state: { storage: DurableStorage; blockConcurrencyWhile(work: () => Promise<void>): void }) {
    for (const warning of checkProductionConfig(process.env).warnings) console.warn(`[config] ${warning}`);
    storage = state.storage;
    openDb = openDurableDatabase(state.storage);
    const seedTarget = openDb;
    state.blockConcurrencyWhile(() =>
      seedDatabase(seedTarget, { production: true, adminPassword: process.env.ADMIN_PASSWORD }),
    );
  }

  fetch(request: Request) {
    return app.fetch(request);
  }
}

export default {
  // Pages and images are served by Cloudflare itself; only the paths in wrangler.jsonc arrive here
  fetch(request: Request, env: Env) {
    const forwarded = new Request(request);
    // Set by Cloudflare, so visitors cannot fake it
    forwarded.headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") ?? "");
    return env.SITE.get(env.SITE.idFromName("main"), { locationHint: "weur" }).fetch(forwarded);
  },
};
