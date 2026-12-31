import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "bun:test";
import { emailLogs, LOCKED_PASSWORD_HASH, seedDatabase, users } from "@shared-soundz/db";
import { createEmailVerification, createSession, getSessionUser } from "./services/auth.ts";
import { createDatabase } from "@shared-soundz/db/client";
import { createApp, type CreateAppOptions } from "./create-app.ts";
import { buildLessonStarts } from "./services/meet.ts";
import { resolveClientIp } from "./services/rate-limit.ts";
import { checkProductionConfig } from "./services/startup.ts";
import { createDatabaseStore, saveUploadedFile } from "./services/uploads.ts";

const DEFAULT_ADMIN = { email: "admin@sharedsoundz.com", password: "SoundzAdmin2026!" };
const PRIVATE_PASSWORD = "a-private-admin-password";
const dir = mkdtempSync(join(tmpdir(), "ssmc-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type App = Awaited<ReturnType<typeof createApp>>;

const newApp = (options: CreateAppOptions = {}) =>
  createApp({ dbPath: ":memory:", bachs: { apiKey: "", webhookSecret: "" }, ...options });

async function call(app: App, method: string, path: string, body?: unknown, cookie = "") {
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { "content-type": "application/json", cookie },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const setCookie = res.headers.get("set-cookie") ?? "";
  return {
    status: res.status,
    data: (await res.json().catch(() => ({}))) as any,
    setCookie,
    cookie: setCookie.split(";")[0] ?? "",
  };
}

const enrolment = (overrides: Record<string, string> = {}) => ({
  programmeId: "prog_piano_beginner",
  fullName: "Tunde Bakare",
  email: "tunde@example.com",
  phone: "+2348091234567",
  country: "Nigeria",
  timezone: "Africa/Lagos",
  previousExperience: "Complete beginner",
  preferredDays: "Tuesday & Thursday",
  preferredTime: "6:00 PM",
  currency: "NGN",
  ...overrides,
});

async function paidEnrolment(app: App, cookie = "", overrides: Record<string, string> = {}) {
  const reg = await call(app, "POST", "/api/registrations", enrolment(overrides), cookie);
  const paid = await call(app, "POST", "/api/payments/verify", { reference: reg.data.reference });
  expect(paid.status).toBe(200);
  return reg.data.registrationId as string;
}

const adminLogin = async (app: App) =>
  (await call(app, "POST", "/api/auth/login", DEFAULT_ADMIN)).cookie;

const signUp = async (app: App, email: string) =>
  (await call(app, "POST", "/api/auth/register", { name: "Ada", email, password: "password123" }))
    .cookie;

const REQUESTED = { days: "Tuesday & Thursday", time: "6:00 PM" };
const lessonTimes = (app: App, cookie: string, id: string, body: Record<string, string>) =>
  call(app, "POST", `/api/admin/registrations/${id}/lesson-times`, body, cookie);
const approve = (app: App, cookie: string, id: string, teacherId: string) =>
  lessonTimes(app, cookie, id, { action: "approve", teacherId, ...REQUESTED });
const teacherIds = async (app: App) =>
  ((await call(app, "GET", "/api/bootstrap")).data.faculty as Array<{ id: string }>).map((x) => x.id);
const myEnrolment = async (app: App, cookie: string) =>
  (await call(app, "GET", "/api/account/overview", undefined, cookie)).data.registrations[0];

describe("payments in production", () => {
  test("refuses checkout without a live key, and never confirms an unpaid one", async () => {
    const dbPath = join(dir, "pay.db");
    const reference = (
      await call(await newApp({ dbPath }), "POST", "/api/registrations", enrolment())
    ).data.reference;

    for (const apiKey of ["", "sk_sandbox_x"]) {
      const app = await newApp({ dbPath, production: true, bachs: { apiKey } });
      expect((await call(app, "POST", "/api/registrations", enrolment())).status).toBe(503);
      const verify = await call(app, "POST", "/api/payments/verify", {
        reference,
        sandboxOutcome: "paid",
      });
      expect(verify.status).toBe(503);
    }
  });
});

describe("paying later from the account", () => {
  const pay = (app: App, id: string, cookie: string) =>
    call(app, "POST", `/api/account/registrations/${id}/pay`, undefined, cookie);

  test("reuses an open checkout, spots one already paid, and replaces an expired one", async () => {
    const checkouts = new Map<string, string>(); // reference -> id
    const state = new Map<string, string>(); // id -> status
    const app = await newApp({
      bachs: {
        apiKey: "sk_sandbox_test",
        webhookSecret: "",
        fetch: async (url, init) => {
          if (init?.method === "POST") {
            const reference = JSON.parse(String(init.body)).reference as string;
            const id = checkouts.get(reference) ?? `chk_${checkouts.size + 1}`;
            checkouts.set(reference, id);
            state.set(id, state.get(id) ?? "open");
            return Response.json(
              { checkout_id: id, checkout_url: `https://checkout.bachs.io/c/${id}`, expires_at: "2099-01-01T00:00:00.000Z" },
              { status: 201 },
            );
          }
          const id = String(url).split("/").pop()!;
          const paid = state.get(id) === "completed";
          return Response.json({
            checkout_id: id,
            status: state.get(id),
            payment_status: paid ? "paid" : "unpaid",
            charge_id: paid ? "chr_1" : null,
            amount: "85000.00",
            currency: "NGN",
          });
        },
      },
    });
    const cookie = await signUp(app, "later@example.com");
    const id = (await call(app, "POST", "/api/registrations", enrolment(), cookie)).data.registrationId;

    expect((await pay(app, id, "")).status).toBe(401);
    expect((await pay(app, id, await signUp(app, "other@example.com"))).status).toBe(404);

    expect((await pay(app, id, cookie)).data.checkoutUrl).toEndWith("/chk_1");
    expect(checkouts.size).toBe(1);

    state.set("chk_1", "expired");
    const twice = await Promise.all([pay(app, id, cookie), pay(app, id, cookie)]);
    for (const r of twice) expect(r.data.checkoutUrl).toEndWith("/chk_2");
    expect(checkouts.size).toBe(2);
    expect((await myEnrolment(app, cookie)).paymentStatus).toBe("pending");

    // Paid on the payment page, but the student never came back to the site
    state.set("chk_2", "completed");
    expect((await pay(app, id, cookie)).data.status).toBe("paid");
    expect(checkouts.size).toBe(2);
    expect(await myEnrolment(app, cookie)).toMatchObject({
      paymentStatus: "paid",
      enrolmentStatus: "confirmed",
    });
  });

  test("waits when an older open checkout has no saved address", async () => {
    const dbPath = join(dir, "older-checkout.db");
    let created = 0;
    const app = await newApp({
      dbPath,
      bachs: {
        apiKey: "sk_sandbox_test",
        webhookSecret: "",
        fetch: async (_url, init) => {
          if (init?.method !== "POST") {
            return Response.json({ checkout_id: "chk_old", status: "open", payment_status: "unpaid", amount: "85000.00", currency: "NGN" });
          }
          created += 1;
          return Response.json(
            { checkout_id: "chk_old", checkout_url: "https://checkout.bachs.io/c/chk_old", expires_at: "2099-01-01T00:00:00.000Z" },
            { status: 201 },
          );
        },
      },
    });
    const cookie = await signUp(app, "older@example.com");
    const id = (await call(app, "POST", "/api/registrations", enrolment(), cookie)).data.registrationId;
    const sqlite = new Database(dbPath);
    sqlite.exec("UPDATE payments SET metadata = '{}'");
    sqlite.close();
    expect((await pay(app, id, cookie)).status).toBe(503);
    expect(created).toBe(1);
  });

  test("a cancelled enrolment cannot be paid for", async () => {
    const app = await newApp();
    const cookie = await signUp(app, "gone@example.com");
    const id = (await call(app, "POST", "/api/registrations", enrolment(), cookie)).data.registrationId;
    await call(app, "PATCH", `/api/admin/registrations/${id}`, { enrolmentStatus: "cancelled" }, await adminLogin(app));
    expect((await pay(app, id, cookie)).status).toBe(409);
  });
});

describe("accounts in production", () => {
  test("published default passwords never work, on new or existing databases", async () => {
    const dbPath = join(dir, "admin.db");
    const dev = await newApp({ dbPath });
    const oldSession = await call(dev, "POST", "/api/auth/login", DEFAULT_ADMIN);
    expect(oldSession.status).toBe(200);

    for (const path of [dbPath, ":memory:"]) {
      const app = await newApp({ dbPath: path, production: true });
      expect((await call(app, "POST", "/api/auth/login", DEFAULT_ADMIN)).status).toBe(401);
      const student = { email: "student@sharedsoundz.com", password: "Student2026!" };
      expect((await call(app, "POST", "/api/auth/login", student)).status).toBe(401);
      const stale = await call(app, "GET", "/api/admin/overview", undefined, oldSession.cookie);
      expect(stale.status).toBe(403);
    }

    process.env.ADMIN_PASSWORD = PRIVATE_PASSWORD;
    try {
      const app = await newApp({ dbPath, production: true });
      const login = { email: DEFAULT_ADMIN.email, password: PRIVATE_PASSWORD };
      const res = await call(app, "POST", "/api/auth/login", login);
      expect(res.status).toBe(200);
      expect(res.setCookie).toContain("Secure");

      // A password chosen later is not overwritten by ADMIN_PASSWORD on restart
      const newPassword = "chosen-in-the-dashboard";
      const changed = await call(
        app,
        "POST",
        "/api/auth/change-password",
        { currentPassword: PRIVATE_PASSWORD, newPassword },
        res.cookie,
      );
      expect(changed.status).toBe(200);
      expect((await call(app, "GET", "/api/admin/overview", undefined, res.cookie)).status).toBe(403);
      expect((await call(app, "GET", "/api/admin/overview", undefined, changed.cookie)).status).toBe(200);
      const restarted = await newApp({ dbPath, production: true });
      expect(
        (await call(restarted, "POST", "/api/auth/login", { ...login, password: newPassword })).status,
      ).toBe(200);
    } finally {
      delete process.env.ADMIN_PASSWORD;
    }
  });

  test("limits repeated sign-in attempts, including parallel ones", async () => {
    const app = await newApp();
    const attempts = await Promise.all(
      Array.from({ length: 12 }, () =>
        call(app, "POST", "/api/auth/login", { ...DEFAULT_ADMIN, password: "wrong" }),
      ),
    );
    expect(attempts.filter((a) => a.status === 401)).toHaveLength(8);
    expect((await call(app, "POST", "/api/auth/login", DEFAULT_ADMIN)).status).toBe(429);
  });

  test("ignores client-supplied forwarding headers unless a proxy is trusted", () => {
    expect(resolveClientIp("1.1.1.1, 2.2.2.2", "9.9.9.9", false)).toBe("9.9.9.9");
    expect(resolveClientIp("1.1.1.1, 2.2.2.2", "9.9.9.9", true)).toBe("2.2.2.2");
  });
});

describe("guest records", () => {
  test("appear only after the account confirms its email", async () => {
    const dbPath = join(dir, "guest.db");
    const app = await newApp({ dbPath });
    await paidEnrolment(app);
    const signUp = (email: string) =>
      call(app, "POST", "/api/auth/register", { name: "Someone", email, password: "password123" });
    const owner = await signUp("tunde@example.com");
    const other = await signUp("other@example.com");
    const overview = (cookie: string) =>
      call(app, "GET", "/api/account/overview", undefined, cookie);

    expect((await overview(owner.cookie)).data.registrations).toHaveLength(0);

    expect((await call(app, "POST", "/api/auth/send-verification", {}, owner.cookie)).status).toBe(200);
    const { db, sqlite } = createDatabase(dbPath);
    const logs = await db.select().from(emailLogs);
    sqlite.close();
    const token = logs.find((l) => l.kind === "email_verification")?.body.match(/verify=(\S+)/)?.[1];
    expect(token).toBeTruthy();

    // Someone else's session cannot use the token
    expect((await call(app, "POST", "/api/auth/verify-email", { token }, other.cookie)).status).toBe(400);
    expect((await call(app, "POST", "/api/auth/verify-email", { token }, owner.cookie)).status).toBe(200);
    expect((await overview(owner.cookie)).data.registrations).toHaveLength(1);
    expect((await overview(other.cookie)).data.registrations).toHaveLength(0);
  });

  test("a confirmed account cannot claim success with someone else's link", async () => {
    const dbPath = join(dir, "other-link.db");
    const app = await newApp({ dbPath });
    const { db, sqlite } = createDatabase(dbPath);
    const mine = await signUp(app, "mine@example.com");
    await signUp(app, "theirs@example.com");
    const idOf = (email: string) =>
      (sqlite.query("SELECT id FROM users WHERE email = ?").get(email) as { id: string }).id;
    const myToken = await createEmailVerification(db, idOf("mine@example.com"));
    const theirToken = await createEmailVerification(db, idOf("theirs@example.com"));
    const verify = async (token: string) =>
      (await call(app, "POST", "/api/auth/verify-email", { token }, mine)).status;
    expect(await verify(myToken)).toBe(200);
    expect(await verify(myToken)).toBe(200);
    expect(await verify(theirToken)).toBe(400);
  });

  test("a sign-in that checked the old password fails once it has changed", async () => {
    const { db } = createDatabase(":memory:");
    const user = { id: "u1", name: "Ada", email: "ada@example.com", createdAt: "now" };
    await db.insert(users).values({ ...user, passwordHash: "new" });
    expect(await createSession(db, "u1", "old")).toBeNull();
    const session = await createSession(db, "u1", "new");
    expect((await getSessionUser(db, session?.token))?.email).toBe("ada@example.com");
  });

  test("an unknown time zone at sign-up is replaced with Lagos", async () => {
    const app = await newApp();
    const account = { name: "Ada", email: "tz@example.com", password: "password123" };
    const res = await call(app, "POST", "/api/auth/register", { ...account, timezone: "London" });
    expect(res.data.user.timezone).toBe("Africa/Lagos");
  });

  test("an admin password with stray spaces is refused, not quietly changed", async () => {
    const { db } = createDatabase(":memory:");
    await seedDatabase(db, { production: true, adminPassword: ` ${PRIVATE_PASSWORD}` });
    const [admin] = await db.select().from(users);
    expect(admin?.passwordHash).toBe(LOCKED_PASSWORD_HASH);
  });

  test("enrolling while signed in shows up without confirmation", async () => {
    const app = await newApp();
    const me = await call(app, "POST", "/api/auth/register", {
      name: "Ada",
      email: "ada@example.com",
      password: "password123",
    });
    await paidEnrolment(app, me.cookie);
    const res = await call(app, "GET", "/api/account/overview", undefined, me.cookie);
    expect(res.data.registrations).toHaveLength(1);
    expect(res.data.registrations[0].assignedTeacher).toBeNull();
  });
});

describe("lessons", () => {
  test("have no link until an admin adds one", async () => {
    const app = await newApp();
    const me = await call(app, "POST", "/api/auth/register", {
      name: "Ada",
      email: "ada@example.com",
      password: "password123",
    });
    const id = await paidEnrolment(app, me.cookie);
    const lessons = async () =>
      (await call(app, "GET", "/api/account/overview", undefined, me.cookie)).data.registrations[0]
        .sessions as Array<{ id: string; meetUrl: string }>;
    const admin = await call(app, "POST", "/api/auth/login", DEFAULT_ADMIN);
    expect((await approve(app, admin.cookie, id, (await teacherIds(app))[0]!)).status).toBe(200);

    const before = await lessons();
    expect(before).toHaveLength(24);
    expect(before.every((l) => l.meetUrl === "")).toBe(true);
    const join = `/api/account/sessions/${before[0]!.id}/join`;
    expect((await call(app, "POST", join, {}, me.cookie)).status).toBe(409);

    const url = "https://meet.google.com/real-room";
    const path = `/api/admin/registrations/${id}/lesson-link`;
    expect((await call(app, "PUT", path, { url }, me.cookie)).status).toBe(403);
    expect((await call(app, "PUT", path, { url: "javascript:alert(1)" }, admin.cookie)).status).toBe(400);
    expect((await call(app, "PUT", path, { url }, admin.cookie)).status).toBe(200);
    expect((await lessons()).every((l) => l.meetUrl === url)).toBe(true);
    const list = await call(app, "GET", "/api/admin/registrations", undefined, admin.cookie);
    expect(list.data.registrations[0].lessonLink).toBe(url);
    expect((await call(app, "POST", join, {}, me.cookie)).data.meetUrl).toBe(url);
  });

  test("clearing the link also clears it in admin once a lesson has ended", async () => {
    const dbPath = join(dir, "old-link.db");
    const app = await newApp({ dbPath });
    const id = await paidEnrolment(app);
    const admin = await adminLogin(app);
    await approve(app, admin, id, (await teacherIds(app))[0]!);
    const path = `/api/admin/registrations/${id}/lesson-link`;
    await call(app, "PUT", path, { url: "https://meet.google.com/old" }, admin);
    createDatabase(dbPath).sqlite.exec(
      "UPDATE lesson_sessions SET scheduled_end = '2020-01-01T00:00:00.000Z' WHERE session_number = 1",
    );
    expect((await call(app, "PUT", path, { url: "" }, admin)).status).toBe(200);
    const list = await call(app, "GET", "/api/admin/registrations", undefined, admin);
    expect(list.data.registrations[0].lessonLink).toBe("");
  });

  test("keep the student's local time across time zones and clock changes", () => {
    const starts = (timeZone: string, after: string, weekdays: number[], count: number) =>
      buildLessonStarts({ after: new Date(after), timeZone, weekdays, hours: 18, minutes: 0, count })
        .map((d) => d.toISOString());

    expect(starts("Africa/Lagos", "2027-01-01T00:00:00Z", [1], 1)).toEqual(["2027-01-04T17:00:00.000Z"]);
    // UK clocks go forward on 28 March 2027
    expect(starts("Europe/London", "2027-03-20T00:00:00Z", [1], 2)).toEqual([
      "2027-03-22T18:00:00.000Z",
      "2027-03-29T17:00:00.000Z",
    ]);
    // Already Tuesday in Sydney while still Monday in UTC
    expect(starts("Australia/Sydney", "2027-01-04T20:00:00Z", [2], 1)).toEqual(["2027-01-05T07:00:00.000Z"]);
    // Today's slot has passed, so it moves to next week
    expect(starts("Africa/Lagos", "2027-01-04T18:00:00Z", [1], 1)).toEqual(["2027-01-11T17:00:00.000Z"]);
  });

  test("rejects an unknown time zone", async () => {
    const res = await call(await newApp(), "POST", "/api/registrations", enrolment({ timezone: "Lagos time" }));
    expect(res.status).toBe(400);
  });

  test("invented links from earlier versions are removed", async () => {
    const dbPath = join(dir, "links.db");
    const app = await newApp({ dbPath });
    const id = await paidEnrolment(app);
    await approve(app, await adminLogin(app), id, (await teacherIds(app))[0]!);
    const { sqlite } = createDatabase(dbPath);
    sqlite.exec("UPDATE lesson_sessions SET meet_url='https://meet.google.com/abc', meet_provider_mode='sandbox'");
    sqlite.close();
    const reopened = createDatabase(dbPath).sqlite;
    expect(reopened.query("SELECT DISTINCT meet_url u FROM lesson_sessions").all()).toEqual([{ u: "" }]);
    reopened.close();
  });
});

describe("lesson times", () => {
  test("no lesson is booked until an admin approves, and only once", async () => {
    const app = await newApp();
    const me = await signUp(app, "tunde@example.com");
    const admin = await adminLogin(app);
    const [teacher] = await teacherIds(app);
    const unpaid = (await call(app, "POST", "/api/registrations", enrolment())).data.registrationId;
    expect((await approve(app, admin, unpaid, teacher!)).status).toBe(409);

    const id = await paidEnrolment(app, me);
    expect(await myEnrolment(app, me)).toMatchObject({ scheduleStatus: "requested", sessions: [] });
    expect(await myEnrolment(app, me)).not.toHaveProperty("adminNotes");
    expect((await call(app, "GET", "/api/admin/overview", undefined, admin)).data.metrics.lessonTimesToApprove).toBe(1);
    const link = `/api/admin/registrations/${id}/lesson-link`;
    expect((await call(app, "PUT", link, { url: "https://meet.google.com/x" }, admin)).status).toBe(409);

    expect((await approve(app, me, id, teacher!)).status).toBe(403);
    expect((await approve(app, admin, id, "nobody")).status).toBe(400);
    const both = await Promise.all([approve(app, admin, id, teacher!), approve(app, admin, id, teacher!)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const mine = await myEnrolment(app, me);
    expect(mine.scheduleStatus).toBe("approved");
    expect(mine.sessions).toHaveLength(24);
    expect(mine.assignedTeacher).toBeTruthy();
  });

  test("a student can decline a suggestion, then accept the next one", async () => {
    const app = await newApp();
    const me = await signUp(app, "tunde@example.com");
    const other = await signUp(app, "other@example.com");
    const admin = await adminLogin(app);
    const teacherId = (await teacherIds(app))[0]!;
    const id = await paidEnrolment(app, me);
    const reply = (action: string, days: string, time: string, cookie = me) =>
      call(app, "POST", `/api/account/registrations/${id}/lesson-times`, { action, days, time }, cookie);
    const propose = (days: string, time: string) =>
      lessonTimes(app, admin, id, { action: "propose", teacherId, days, time, note: "Sorry!" });

    expect((await propose("Monday", "9:00 AM")).status).toBe(400);
    expect((await propose("Monday and Friday", "9:00 AM")).status).toBe(200);
    expect(await myEnrolment(app, me)).toMatchObject({
      scheduleStatus: "proposed", proposedDays: "Monday and Friday", scheduleNote: "Sorry!", sessions: [],
    });

    expect((await reply("accept", "Monday and Friday", "9:00 AM", other)).status).toBe(404);
    expect((await reply("accept", "Monday and Friday", "10:00 AM")).status).toBe(409);
    expect((await reply("request", "Monday", "10:00 AM")).status).toBe(400);
    expect((await reply("request", "Monday and Sunday", "10:00 AM")).status).toBe(200);
    // The admin's screen still shows the old request
    expect((await approve(app, admin, id, teacherId)).status).toBe(409);

    await propose("Monday and Sunday", "11:00 AM");
    expect((await reply("accept", "Monday and Sunday", "11:00 AM")).status).toBe(200);
    const mine = await myEnrolment(app, me);
    expect(mine).toMatchObject({ scheduleStatus: "approved", preferredTime: "11:00 AM" });
    expect(new Set(mine.sessions.map((l: any) => new Date(l.scheduledStart).getUTCDay()))).toEqual(new Set([0, 1]));
    expect(mine.sessions[0].scheduledStart).toContain("T10:00");
    expect((await reply("request", "Monday and Friday", "9:00 AM")).status).toBe(409);
  });

  test("a teacher is never booked for two students at once", async () => {
    const app = await newApp();
    const admin = await adminLogin(app);
    const [first, second] = await teacherIds(app);
    const a = await paidEnrolment(app);
    const b = await paidEnrolment(app, "", { email: "b@example.com", fullName: "Bola Ige" });
    expect((await approve(app, admin, a, first!)).status).toBe(200);
    const clash = await approve(app, admin, b, first!);
    expect(clash.status).toBe(409);
    expect(clash.data.error).toContain("Tunde Bakare");
    // 6:30 overlaps a 45 minute lesson from 6:00; 6:45 does not
    const propose = (time: string) =>
      lessonTimes(app, admin, b, { action: "propose", teacherId: first!, days: "Tuesday and Sunday", time });
    expect((await propose("6:30 PM")).status).toBe(409);
    expect((await propose("6:45 PM")).status).toBe(200);

    expect((await approve(app, admin, b, second!)).status).toBe(200);
    const move = await call(app, "PATCH", `/api/admin/registrations/${b}`, { assignedTeacherId: first }, admin);
    expect(move.status).toBe(409);
  });

  test("terms booked before approval existed keep their lessons", async () => {
    const dbPath = join(dir, "old.db");
    const app = await newApp({ dbPath });
    const booked = await paidEnrolment(app);
    const waiting = await paidEnrolment(app);
    await approve(app, await adminLogin(app), booked, (await teacherIds(app))[0]!);
    const { sqlite } = createDatabase(dbPath);
    for (const c of ["schedule_status", "proposed_days", "proposed_time", "schedule_note"]) {
      sqlite.exec(`ALTER TABLE registrations DROP COLUMN ${c}`);
    }
    for (const c of ["original_start", "requested_start", "move_note"]) {
      sqlite.exec(`ALTER TABLE lesson_sessions DROP COLUMN ${c}`);
    }
    sqlite.close();
    const reopened = createDatabase(dbPath).sqlite;
    expect(reopened.query("SELECT DISTINCT original_start s FROM lesson_sessions").all()).toEqual([{ s: "" }]);
    const statusOf = (id: string) =>
      reopened.query("SELECT schedule_status s FROM registrations WHERE id = ?").get(id);
    expect(statusOf(booked)).toEqual({ s: "approved" });
    expect(statusOf(waiting)).toEqual({ s: "requested" });
    reopened.close();
  });
});

describe("moving lessons", () => {
  const inDays = (lesson: any, days: number) =>
    new Date(Date.parse(lesson.scheduledStart) + days * 86_400_000).toISOString();

  async function bookedStudent(app: App, admin: string, email: string, days: string) {
    const cookie = await signUp(app, email);
    const id = await paidEnrolment(app, cookie, { email, preferredDays: days });
    const [teacherId] = await teacherIds(app);
    const times = { action: "approve", teacherId: teacherId!, days, time: "6:00 PM" };
    expect((await lessonTimes(app, admin, id, times)).status).toBe(200);
    return { cookie, id, lessons: (await myEnrolment(app, cookie)).sessions as any[] };
  }

  test("a student asks, and the lesson moves only when an admin accepts", async () => {
    const app = await newApp();
    const admin = await adminLogin(app);
    const me = await bookedStudent(app, admin, "a@example.com", "Tuesday and Thursday");
    const busy = await bookedStudent(app, admin, "b@example.com", "Monday and Friday");
    const other = await signUp(app, "c@example.com");
    const lesson = me.lessons[4];
    const ask = (start: string, cookie = me.cookie) =>
      call(app, "POST", `/api/account/sessions/${lesson.id}/move-request`, { start, note: "Exam" }, cookie);
    const answer = (action: string, start: string, cookie = admin) =>
      call(app, "POST", `/api/admin/sessions/${lesson.id}/move`, { action, start }, cookie);
    const current = async () =>
      (await myEnrolment(app, me.cookie)).sessions.find((l: any) => l.id === lesson.id);
    const metric = async () =>
      (await call(app, "GET", "/api/admin/overview", undefined, admin)).data.metrics.lessonMovesToApprove;

    const target = inDays(lesson, 1); // Wednesday or Friday, one hour later to stay free
    const free = new Date(Date.parse(target) + 3_600_000).toISOString();
    expect((await ask(free, other)).status).toBe(404);
    expect((await ask("2020-01-01T10:00:00.000Z")).status).toBe(400);
    expect((await ask("tomorrow")).status).toBe(400);
    expect((await ask(me.lessons[6].scheduledStart)).data.error).toContain("You already have");
    const taken = busy.lessons[6].scheduledStart;
    const refused = await ask(taken);
    expect(refused.status).toBe(409);
    expect(refused.data.error).toBe("Your teacher is busy then. Choose another time.");

    expect((await ask(free)).status).toBe(200);
    expect(await current()).toMatchObject({ scheduledStart: lesson.scheduledStart, requestedStart: free });
    expect(await metric()).toBe(1);
    expect((await answer("accept", free, me.cookie)).status).toBe(403);
    expect((await answer("accept", target)).status).toBe(409);
    expect((await answer("decline", free)).status).toBe(200);
    expect(await current()).toMatchObject({ scheduledStart: lesson.scheduledStart, requestedStart: "" });

    await ask(free);
    expect((await ask("")).status).toBe(200);
    expect(await metric()).toBe(0);
    await ask(free);
    expect((await answer("accept", free)).status).toBe(200);
    const moved = await current();
    expect(moved).toMatchObject({
      scheduledStart: free, originalStart: lesson.scheduledStart, requestedStart: "",
    });
    expect(Date.parse(moved.scheduledEnd) - Date.parse(free)).toBe(45 * 60_000);
  });

  test("an admin can move a lesson directly, but never onto another one", async () => {
    const app = await newApp();
    const admin = await adminLogin(app);
    const me = await bookedStudent(app, admin, "a@example.com", "Tuesday and Thursday");
    const busy = await bookedStudent(app, admin, "b@example.com", "Monday and Friday");
    const move = (id: string, start: string) =>
      call(app, "POST", `/api/admin/sessions/${id}/move`, { action: "move", start }, admin);

    const clash = await move(me.lessons[2].id, busy.lessons[8].scheduledStart);
    expect(clash.status).toBe(409);
    expect(clash.data.error).toContain("already teaches");
    // The last lesson of the term can move past the end, and the first keeps its history
    const last = me.lessons[23];
    const later = inDays(last, 7);
    expect((await move(last.id, later)).status).toBe(200);
    expect((await move(last.id, inDays(last, 14))).status).toBe(200);
    const mine = await myEnrolment(app, me.cookie);
    expect(mine.sessions[23].originalStart).toBe(last.scheduledStart);
    expect(mine.termEnd).toBe(mine.sessions[23].scheduledEnd);

    // A lesson cannot be ticked before it starts
    const early = await call(app, "PATCH", `/api/account/sessions/${me.lessons[0].id}/toggle`, { completed: true }, me.cookie);
    expect(early.status).toBe(409);
    const list = await call(app, "GET", `/api/admin/registrations/${me.id}/lessons`, undefined, admin);
    expect(list.data.lessons).toHaveLength(24);
  });
});

describe("data safety", () => {
  test("backup includes recent writes", async () => {
    const app = await newApp({ dbPath: join(dir, "live.db") });
    const admin = await call(app, "POST", "/api/auth/login", DEFAULT_ADMIN);
    await paidEnrolment(app);
    const res = await app.handle(
      new Request("http://localhost/api/admin/backup", { headers: { cookie: admin.cookie } }),
    );
    expect(res.status).toBe(200);
    const file = join(dir, "backup.db");
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    const backup = new Database(file, { readonly: true });
    expect(backup.query("SELECT payment_status s FROM registrations").all()).toEqual([{ s: "paid" }]);
    backup.close();
  });

  test("uploads kept in the database come back unchanged", async () => {
    const { db } = createDatabase(":memory:");
    const store = createDatabaseStore(db);
    const bytes = crypto.getRandomValues(new Uint8Array(50_000));
    const saved = await saveUploadedFile(store, new File([bytes], "My CV.pdf"), "cv");
    const back = await store.read("cvs", saved.relativeUrl);
    expect(back?.type).toBe("application/pdf");
    expect(new Uint8Array(await back!.arrayBuffer())).toEqual(bytes);
    expect(await store.read("products", saved.relativeUrl)).toBeNull();
    const huge = new File([new Uint8Array(4 * 1024 * 1024 + 1)], "a.pdf");
    expect(saveUploadedFile(store, huge, "cv")).rejects.toThrow("4 MB");
  });

  test("refuses to build for Vercel without a hosted database", () => {
    expect(checkProductionConfig({ VERCEL: "1" }).errors).toHaveLength(1);
    expect(checkProductionConfig({ VERCEL: "1", TURSO_DATABASE_URL: "libsql://x" }).errors).toHaveLength(0);
  });

  test("refuses to start on Cloud Run or Render without a hosted database unless data loss is accepted", () => {
    expect(checkProductionConfig({ K_SERVICE: "x" }).errors).toHaveLength(1);
    expect(checkProductionConfig({ RENDER: "true" }).errors).toHaveLength(1);
    expect(checkProductionConfig({ RENDER: "true", TURSO_DATABASE_URL: "libsql://x" }).errors).toHaveLength(0);
    expect(checkProductionConfig({ K_SERVICE: "x", ALLOW_EPHEMERAL_DATA: "true" }).errors).toHaveLength(0);
    expect(checkProductionConfig({}).errors).toHaveLength(0);
  });
});
