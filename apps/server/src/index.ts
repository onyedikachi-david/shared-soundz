import { createApp } from "./app.ts";

const runtimeEnv = process.env;
const nodeEnvKey = "NODE_ENV";
const isProd = runtimeEnv[nodeEnvKey] === "production";
const hostname = runtimeEnv.HOST ?? "0.0.0.0";
const port = Number(runtimeEnv.PORT ?? (isProd ? 8080 : 3001));

const app = await createApp({
  serveWebDist: isProd,
});

app.listen({ hostname, port });
console.log(
  `Shared Soundz Musical Consult API listening on http://${hostname}:${port} (OpenAPI at /openapi)`,
);
