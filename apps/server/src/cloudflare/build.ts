import { join, resolve } from "node:path";
import { aot } from "elysia/plugin/aot/bun";

/** Bundles the server for Cloudflare with every route compiled ahead of time. */
const outdir = resolve(import.meta.dir, "../../dist/cloudflare");
const bundle = await Bun.build({
  entrypoints: [join(import.meta.dir, "worker.ts"), join(import.meta.dir, "app.ts")],
  outdir,
  target: "browser",
  conditions: ["workerd"],
  // Wrangler adds these, with its own stand-ins for Node
  external: ["node:*", "nodemailer"],
  // strip: fail here, not on the live site, if a route still needs to generate code
  plugins: [aot(join(import.meta.dir, "app.ts"), { target: "workerd", strip: true })],
});
if (!bundle.success) {
  for (const log of bundle.logs) console.error(log);
  process.exit(1);
}

// Elysia can miss a route that will not match its compiled copy, and that route then fails on
// every request. Preparing them all here stops the deploy instead.
const { default: app } = await import(resolve(outdir, "app.js"));
app.compile();
process.exit(0);
