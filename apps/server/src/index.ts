import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 3001);
const isProd = process.env.NODE_ENV === "production";

const app = await createApp({
  serveWebDist: isProd,
});

app.listen(port);
console.log(
  `Shared Soundz Musical Consult API listening on http://127.0.0.1:${port} (OpenAPI at /openapi)`,
);
