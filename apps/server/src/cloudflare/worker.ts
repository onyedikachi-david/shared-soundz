import { seedDatabase } from "@shared-soundz/db";
import type { DurableStorage } from "@shared-soundz/db/durable";
import { checkProductionConfig } from "../services/startup.ts";
import { isTestSite, prepareTestSite } from "../services/test-site.ts";
import app, { openSite } from "./app.ts";

interface Env {
  SITE: {
    idFromName(name: string): unknown;
    get(id: unknown, options?: { locationHint?: string }): { fetch(request: Request): Promise<Response> };
  };
}

/** The one server behind the site. Cloudflare keeps its SQLite database when it sleeps. */
export class Site {
  constructor(state: { storage: DurableStorage; blockConcurrencyWhile(work: () => Promise<void>): void }) {
    for (const warning of checkProductionConfig(process.env).warnings) console.warn(`[config] ${warning}`);
    const db = openSite(state.storage);
    state.blockConcurrencyWhile(async () => {
      await seedDatabase(db, { production: true, adminPassword: process.env.ADMIN_PASSWORD });
      if (isTestSite()) await prepareTestSite(db, (request) => app.fetch(request));
    });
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
