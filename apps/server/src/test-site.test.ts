import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { registrations, seedDatabase, users } from "@shared-soundz/db";
import { createDatabase } from "@shared-soundz/db/client";
import { buildApp } from "./app.ts";
import { isTestSite, prepareTestSite } from "./services/test-site.ts";
import { createDatabaseStore } from "./services/uploads.ts";

const TEST_PASSWORD = "only-for-these-tests";

async function setup() {
  const { db } = createDatabase(":memory:");
  await seedDatabase(db, { production: true });
  const app = buildApp({ db, files: createDatabaseStore(db), backup: async () => null });
  const send = (request: Request) => app.fetch(request);
  const signIn = async (email: string, password: string) =>
    send(
      new Request("http://test.site/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      }),
    );
  const count = async () => (await db.select().from(registrations)).length;
  return { db, send, signIn, count };
}

test("the test site is only on when asked for, and never with a live payment key", async () => {
  expect(isTestSite({})).toBe(false);
  expect(isTestSite({ TEST_SITE: "true" })).toBe(true);
  expect(isTestSite({ TEST_SITE: "true", BACHS_API_KEY: "sk_live_x" })).toBe(false);
  const { db, send, count } = await setup();
  await prepareTestSite(db, send, { TEST_PASSWORD });
  expect(await count()).toBe(0);
  expect(await db.select().from(users)).toHaveLength(1);
});

test("fills the test site once, and keeps its password up to date", async () => {
  const { db, send, signIn, count } = await setup();
  const env = { TEST_SITE: "true", TEST_PASSWORD, BACHS_API_KEY: "sk_sandbox_x" };
  // The first start is cut off halfway, and the next one begins again
  const quiet = console.error;
  console.error = () => {};
  let left = 6;
  await prepareTestSite(db, (r) => (left-- > 0 ? send(r) : new Response("", { status: 503 })), env);
  console.error = quiet;
  expect(await count()).toBeGreaterThan(0);
  await prepareTestSite(db, send, env);
  expect(env.BACHS_API_KEY).toBe("sk_sandbox_x");
  expect(await count()).toBe(5);

  const teacher = await signIn("teacher@example.com", TEST_PASSWORD);
  const cookie = teacher.headers.get("set-cookie")!.split(";")[0]!;
  const me: any = await (
    await send(new Request("http://test.site/api/teacher/me", { headers: { cookie } }))
  ).json();
  expect(me.statements.some((s: any) => s.status === "ready" && s.net > 0)).toBe(true);
  expect((await signIn("admin@sharedsoundz.com", TEST_PASSWORD)).status).toBe(200);

  const isSignedIn = async () =>
    (await send(new Request("http://test.site/api/teacher/me", { headers: { cookie } }))).ok;
  await prepareTestSite(db, send, env);
  expect(await isSignedIn()).toBe(true);
  await prepareTestSite(db, send, { ...env, TEST_PASSWORD: "another-test-password" });
  expect(await count()).toBe(5);
  expect(await isSignedIn()).toBe(false);
  expect((await signIn("parent@example.com", TEST_PASSWORD)).status).toBe(401);
  expect((await signIn("parent@example.com", "another-test-password")).status).toBe(200);

  await prepareTestSite(db, send, { TEST_SITE: "true" });
  const [admin] = await db.select().from(users).where(eq(users.email, "admin@sharedsoundz.com"));
  expect(admin!.passwordHash).toBe("!locked");
});
