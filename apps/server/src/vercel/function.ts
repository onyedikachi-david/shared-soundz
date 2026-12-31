import { remoteDatabaseConfig } from "@shared-soundz/db";
import { createApp } from "../app.ts";

// Answers every /api and /uploads request on Vercel. The build has already set up the database.
const remoteDatabase = remoteDatabaseConfig();
if (!remoteDatabase) throw new Error("TURSO_DATABASE_URL is not set.");
const app = await createApp({ production: true, remoteDatabase });

export default { fetch: (request: Request) => app.handle(request) };
