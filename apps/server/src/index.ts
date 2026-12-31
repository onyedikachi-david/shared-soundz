import { seedDatabase } from "@shared-soundz/db";
import { connectRemoteDatabase, remoteDatabaseConfig } from "@shared-soundz/db/client";
import { createApp } from "./create-app.ts";
import { checkProductionConfig } from "./services/startup.ts";

const runtimeEnv = process.env;
const nodeEnvKey = "NODE_ENV";
const isProd = runtimeEnv[nodeEnvKey] === "production";
const hostname = runtimeEnv.HOST ?? "0.0.0.0";
const port = Number(runtimeEnv.PORT ?? (isProd ? 8080 : 3001));

if (isProd) {
  const { errors, warnings } = checkProductionConfig(runtimeEnv);
  for (const warning of warnings) console.warn(`[config] ${warning}`);
  if (errors.length > 0) {
    for (const error of errors) console.error(`[config] ${error}`);
    process.exit(1);
  }
}

// Hosts that wipe their disk keep records and uploads in a hosted Turso database instead
const remoteDatabase = remoteDatabaseConfig();
if (remoteDatabase) {
  const remote = connectRemoteDatabase(remoteDatabase);
  await remote.migrate();
  await seedDatabase(remote.db, { production: isProd, adminPassword: runtimeEnv.ADMIN_PASSWORD });
}

const app = await createApp({
  ...(remoteDatabase && { remoteDatabase }),
  serveWebDist: isProd,
  production: isProd,
});

app.listen({ hostname, port });
console.log(
  `Shared Soundz Musical Consult API listening on http://${hostname}:${port} (OpenAPI at /openapi)`,
);
