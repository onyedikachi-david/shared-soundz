import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { seedDatabase } from "@shared-soundz/db";
import { connectRemoteDatabase, copyRemoteDatabase, createDatabase } from "@shared-soundz/db/client";
import { buildApp, type AppOptions, type Backend } from "./app.ts";
import { createDatabaseStore, type FileStore } from "./services/uploads.ts";

export interface CreateAppOptions extends AppOptions {
  dbPath?: string;
  /** Uses a hosted Turso database for records and uploads. Its schema must be set up already. */
  remoteDatabase?: { url: string; authToken?: string };
  serveWebDist?: boolean;
}

/** The site on a Bun server, with a local SQLite file or a hosted Turso database. */
export async function createApp(options: CreateAppOptions = {}) {
  const backend = options.remoteDatabase
    ? remoteBackend(options.remoteDatabase)
    : await localBackend(options);
  const app = buildApp(backend, options);

  // Serve built React frontend in production (same-origin)
  if (options.serveWebDist) {
    const webDistCandidates = [
      process.env.WEB_DIST_DIR ? resolve(process.env.WEB_DIST_DIR) : null,
      resolve(process.cwd(), "apps/web/dist"),
      resolve(dirname(process.execPath), "apps/web/dist"),
      resolve(import.meta.dir, "../../web/dist"),
    ].filter((dir): dir is string => Boolean(dir));
    const webDist = webDistCandidates.find((dir) => existsSync(dir));
    if (webDist) {
      const serveStaticOrSpa = ({ path }: { path: string }) => {
        if (path.startsWith("/api/") || path.startsWith("/uploads/")) {
          return new Response("Not Found", { status: 404 });
        }
        const relPath = path === "/" ? "index.html" : path.replace(/^\/+/, "");
        const candidate = resolve(webDist, relPath);
        if (
          candidate.startsWith(webDist) &&
          existsSync(candidate) &&
          statSync(candidate).isFile()
        ) {
          return Bun.file(candidate);
        }
        return Bun.file(join(webDist, "index.html"));
      };
      app.get("/", serveStaticOrSpa);
      app.get("/*", serveStaticOrSpa);
    }
  }
  return app;
}

async function localBackend({ dbPath, production }: CreateAppOptions): Promise<Backend> {
  const { db, sqlite, path } = createDatabase(dbPath);
  await seedDatabase(db, { production, adminPassword: process.env.ADMIN_PASSWORD });
  return {
    db,
    files: createDiskStore(),
    async backup() {
      if (!existsSync(path)) return null;
      // Recent writes live in the -wal file, so copying the .db file alone would miss them
      return readSnapshot((target) => sqlite.query("VACUUM INTO ?").run(target));
    },
  };
}

function remoteBackend(config: { url: string; authToken?: string }): Backend {
  const { db, client } = connectRemoteDatabase(config);
  return {
    db,
    files: createDatabaseStore(db),
    backup: () => readSnapshot((target) => copyRemoteDatabase(client, target)),
  };
}

async function readSnapshot(write: (target: string) => unknown) {
  const snapshot = join(tmpdir(), `shared-soundz-${crypto.randomUUID()}.db`);
  try {
    await write(snapshot);
    return { data: readFileSync(snapshot), extension: "db" as const };
  } finally {
    rmSync(snapshot, { force: true });
  }
}

function createDiskStore(root = resolve(process.env.UPLOAD_DIR ?? "./uploads")): FileStore {
  for (const folder of ["cvs", "products"]) mkdirSync(join(root, folder), { recursive: true });
  return {
    async save(folder, name, file) {
      await Bun.write(join(root, folder, basename(name)), file);
    },
    async read(folder, name) {
      const path = join(root, folder, basename(name));
      return existsSync(path) ? Bun.file(path) : null;
    },
  };
}
