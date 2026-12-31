import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { seedDatabase } from "@shared-soundz/db";
import { connectRemoteDatabase, remoteDatabaseConfig } from "@shared-soundz/db/client";
import { checkProductionConfig } from "../services/startup.ts";

/**
 * Prepares one Vercel deployment: sets up the hosted database, then writes the site and the
 * bundled server in Vercel's Build Output format. The server is bundled here because Vercel's own
 * builder renames the workspace's .ts files without updating the imports between them.
 */
const root = resolve(import.meta.dir, "../../../..");
const output = join(root, ".vercel/output");
const serverDir = join(output, "functions/server.func");
const writeJson = (path: string, value: unknown) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

const { errors, warnings } = checkProductionConfig({ ...process.env, VERCEL: "1" });
for (const warning of warnings) console.warn(`[config] ${warning}`);
const config = remoteDatabaseConfig();
if (!config || errors.length > 0) {
  for (const error of errors) console.error(`[config] ${error}`);
  process.exit(1);
}

rmSync(output, { recursive: true, force: true });
mkdirSync(serverDir, { recursive: true });
cpSync(join(root, "apps/web/dist"), join(output, "static"), { recursive: true });

const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "function.ts")],
  outdir: serverDir,
  naming: "index.js",
  target: "bun",
});
if (!bundle.success) {
  for (const log of bundle.logs) console.error(log);
  process.exit(1);
}

writeJson(join(serverDir, "package.json"), { type: "module" });
writeJson(join(serverDir, ".vc-config.json"), {
  runtime: "bun1.x",
  handler: "index.js",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  maxDuration: 30,
});
writeJson(join(output, "config.json"), {
  version: 3,
  routes: [
    {
      src: "/assets/.*",
      headers: { "cache-control": "public, max-age=31536000, immutable" },
      continue: true,
    },
    { src: "/(?:api|uploads)/.*|/healthz", dest: "/server" },
    // Page addresses have no dot; files do. Kept free of "handle" steps, because Vercel's builder
    // adds its own error rules in front of those.
    { src: "/[^.]*", dest: "/index.html" },
    { handle: "filesystem" },
  ],
});

// Last, so that a failed build leaves the live database untouched
const remote = connectRemoteDatabase(config);
await remote.migrate();
await seedDatabase(remote.db, { production: true, adminPassword: process.env.ADMIN_PASSWORD });
console.log("Vercel output written and database ready.");
