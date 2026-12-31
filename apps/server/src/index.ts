import { createApp } from "./app.ts";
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

const app = await createApp({
  serveWebDist: isProd,
  production: isProd,
});

app.listen({ hostname, port });
console.log(
  `Shared Soundz Musical Consult API listening on http://${hostname}:${port} (OpenAPI at /openapi)`,
);
