import { afterAll, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./create-app.ts";
import { monthOf } from "./services/earnings.ts";

const dir = mkdtempSync(join(tmpdir(), "ssmc-teach-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
type App = Awaited<ReturnType<typeof createApp>>;

const ADMIN = { email: "admin@sharedsoundz.com", password: "SoundzAdmin2026!" };
const PROFILE = {
  fullName: "Ngozi Eze",
  phone: "+2348091112222",
  country: "Nigeria",
  instruments: ["piano"],
  qualifications: "ABRSM Grade 8",
  biography: "I have taught piano to children and adults in Lagos for nine years.",
  portfolioUrl: "https://example.com/ngozi",
  meetingUrl: "https://meet.example.com/ngozi",
};
const BANK = { bankName: "Test Bank", accountNumber: "0123456789", accountName: "Ngozi Eze" };
// Tuesday and Thursday, 5pm to 7pm in Lagos
const FREE = ["2-17", "2-18", "4-17", "4-18"];

async function call(app: App, method: string, path: string, body?: unknown, cookie = "") {
  const form = body instanceof FormData;
  const res = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: { cookie, ...(form ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }),
    }),
  );
  return {
    status: res.status,
    data: (await res.json().catch(() => ({}))) as any,
    cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "",
  };
}

const signUp = async (app: App, email: string, role = "student") =>
  (await call(app, "POST", "/api/auth/register", { name: "Ada Obi", email, password: "password123", role })).cookie;

const photo = (name: string) => {
  const form = new FormData();
  form.append("image", new File(["x"], name));
  return form;
};

let count = 0;
async function setup() {
  const dbPath = join(dir, `t${count++}.db`);
  const app = await createApp({ dbPath, bachs: { apiKey: "", webhookSecret: "" } });
  const sql = (q: string) => {
    const db = new Database(dbPath);
    db.exec(q);
    db.close();
  };
  const admin = (await call(app, "POST", "/api/auth/login", ADMIN)).cookie;
  const addTeacher = async (email: string, slots = FREE) => {
    const cookie = await signUp(app, email, "teacher");
    const t = (method: string, path: string, body?: unknown) =>
      call(app, method, `/api/teacher${path}`, body, cookie);
    expect((await t("PUT", "/profile", PROFILE)).status).toBe(200);
    expect((await t("POST", "/photo", photo("me.jpg"))).status).toBe(200);
    expect((await t("PUT", "/availability", { timezone: "Africa/Lagos", slots })).status).toBe(200);
    expect((await t("POST", "/submit")).status).toBe(200);
    const id = (await t("GET", "/me")).data.profile.id as string;
    return { cookie, t, id };
  };
  const approve = (id: string) =>
    call(app, "PATCH", `/api/admin/teachers/${id}`, { reviewStatus: "approved" }, admin);
  const options = async (tz = "Africa/Lagos", cookie = "") =>
    (await call(app, "GET", `/api/programmes/prog_piano_beginner/teachers?tz=${encodeURIComponent(tz)}`, undefined, cookie))
      .data.teachers as Array<{ id: string; open: string[]; reviews: any[] }>;
  const book = (cookie: string, teacherId: string, over = {}) =>
    call(app, "POST", "/api/registrations", {
      programmeId: "prog_piano_beginner",
      fullName: "Tunde Bakare",
      email: "tunde@example.com",
      phone: "+2348091234567",
      country: "Nigeria",
      timezone: "Africa/Lagos",
      previousExperience: "Complete beginner",
      preferredDays: "Tuesday and Thursday",
      preferredTime: "6:00 PM",
      currency: "NGN",
      teacherId,
      ...over,
    }, cookie);
  const pay = (reference: string) => call(app, "POST", "/api/payments/verify", { reference });
  const mine = async (cookie: string) =>
    (await call(app, "GET", "/api/account/overview", undefined, cookie)).data.registrations;
  return { app, sql, admin, addTeacher, approve, options, book, pay, mine };
}

describe("teacher profiles", () => {
  test("families only see approved teachers, and never bank details", async () => {
    const { app, admin, addTeacher, approve, options } = await setup();
    const teacher = await addTeacher("ngozi@example.com");
    await teacher.t("PUT", "/bank", BANK);
    const faculty = async () =>
      (await call(app, "GET", "/api/bootstrap")).data.faculty.find((f: any) => f.id === teacher.id);
    expect(await faculty()).toBeUndefined();
    expect(await options()).toHaveLength(0);

    expect((await approve(teacher.id)).status).toBe(200);
    expect(await faculty()).toMatchObject({ bookable: true, rating: null, instruments: ["piano"] });
    expect(JSON.stringify((await call(app, "GET", "/api/bootstrap")).data)).not.toContain(BANK.accountNumber);
    expect((await options())[0]!.open.sort()).toEqual(FREE);
    // The same times on a clock in London, an hour behind in winter and level in summer
    expect((await options("Europe/London"))[0]!.open.length).toBeGreaterThan(0);

    await call(app, "PATCH", `/api/admin/teachers/${teacher.id}`, { active: false }, admin);
    expect(await options()).toHaveLength(0);
    expect((await call(app, "DELETE", `/api/admin/teachers/${teacher.id}`, undefined, admin)).status).toBe(200);
  });

  test("keeps out strangers, scripts and unfinished profiles", async () => {
    const { app, addTeacher, sql } = await setup();
    const student = await signUp(app, "s@example.com");
    expect((await call(app, "GET", "/api/teacher/me", undefined, student)).status).toBe(403);
    expect((await call(app, "GET", "/api/teacher/me")).status).toBe(403);
    const draft = await signUp(app, "draft@example.com", "teacher");
    expect((await call(app, "POST", "/api/teacher/submit", undefined, draft)).status).toBe(400);
    const { t } = await addTeacher("ngozi@example.com");
    expect((await t("POST", "/photo", photo("me.svg"))).status).toBe(400);
    expect((await t("PUT", "/profile", { ...PROFILE, portfolioUrl: "javascript:alert(1)" })).status).toBe(400);
    // A profile the school added is only handed over once the address is confirmed
    const taken = await signUp(app, "emeka.nwosu@sharedsoundz.com", "teacher");
    expect((await call(app, "GET", "/api/teacher/me", undefined, taken)).status).toBe(409);
    sql("UPDATE users SET email_verified = 1 WHERE email = 'emeka.nwosu@sharedsoundz.com'");
    expect((await call(app, "GET", "/api/teacher/me", undefined, taken)).data.profile.id).toBe("tch_01");
  });
});

describe("booking a teacher", () => {
  test("holds the times while paying, books them once paid, and never twice", async () => {
    const { app, addTeacher, approve, options, book, pay, mine, sql } = await setup();
    const teacher = await addTeacher("ngozi@example.com");
    await approve(teacher.id);
    const a = await signUp(app, "a@example.com");
    const b = await signUp(app, "b@example.com");

    expect((await book("", teacher.id)).status).toBe(401);
    expect((await book(a, teacher.id, { preferredTime: "9:00 AM" })).status).toBe(409);
    const [first, second] = await Promise.all([book(a, teacher.id), book(b, teacher.id)]);
    expect([first.status, second.status].filter((s) => s === 200).length).toBeLessThanOrEqual(1);

    const booking = await book(a, teacher.id);
    const winner = booking.status === 200 ? a : b;
    const loser = winner === a ? b : a;
    const reference = booking.status === 200 ? booking.data.reference : second.data.reference;
    expect((await book(loser, teacher.id)).status).toBe(409);
    expect((await options("Africa/Lagos", loser))[0]!.open.sort()).toEqual(["2-17", "4-17"]);
    // Their own hold does not get in the way of trying again
    expect((await options("Africa/Lagos", winner))[0]!.open.sort()).toEqual(FREE);

    expect((await pay(reference)).status).toBe(200);
    const reg = (await mine(winner)).find((r: any) => r.reference === reference);
    expect(reg.scheduleStatus).toBe("approved");
    expect(reg.sessions).toHaveLength(24);
    expect(reg.sessions[0].meetUrl).toBe(PROFILE.meetingUrl);
    expect(reg.platformPercent).toBeUndefined();
    expect(Date.parse(reg.sessions[0].scheduledStart)).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    const me = (await teacher.t("GET", "/me")).data;
    expect(me.notices[0].message).toContain("Tunde Bakare");
    expect(JSON.stringify(me)).not.toContain("tunde@example.com");
    expect((await options("Africa/Lagos", winner))[0]!.open.sort()).toEqual(["2-17", "4-17"]);

    // A hold that ran out frees the times. If the first family pays late, the school steps in.
    const late = await book(loser, teacher.id, { preferredTime: "5:00 PM" });
    expect(late.status).toBe(200);
    sql(`UPDATE registrations SET hold_until = '2020-01-01' WHERE reference = '${late.data.reference}'`);
    const c = await signUp(app, "c@example.com");
    const quick = await book(c, teacher.id, { preferredTime: "5:00 PM" });
    expect((await pay(quick.data.reference)).status).toBe(200);
    expect((await pay(late.data.reference)).status).toBe(200);
    const waiting = (await mine(loser)).find((r: any) => r.reference === late.data.reference);
    expect(waiting.paymentStatus).toBe("paid");
    expect(waiting.scheduleStatus).toBe("requested");
    expect(waiting.sessions).toHaveLength(0);
  });
});

describe("teacher pay", () => {
  test("unlocks a month once it is over and every lesson is ticked, once only", async () => {
    const { app, sql, admin, addTeacher, approve, book, pay, mine } = await setup();
    const teacher = await addTeacher("ngozi@example.com");
    await approve(teacher.id);
    const student = await signUp(app, "a@example.com");
    const set = (percent: number) => call(app, "PUT", "/api/admin/platform-percent", { percent }, admin);
    await set(25);
    const reference = (await book(student, teacher.id)).data.reference;
    await pay(reference);
    await set(50); // must not touch the course already sold

    const reg = (await mine(student))[0];
    const price = reg.amount as number;
    const statements = async () => (await teacher.t("GET", "/me")).data.statements as any[];
    const total = (await statements()).reduce((n, s) => n + s.net, 0);
    expect(total).toBe(price - Math.ceil(price * 0.25));
    // The school must leave the whole term's pay in Bachs, and that of a course with no teacher yet
    const owed = async () => (await call(app, "GET", "/api/admin/money", undefined, admin)).data.owedToTeachers;
    expect(await owed()).toEqual({ NGN: total });
    const other = await signUp(app, "waiting@example.com");
    const waiting = (await book(other, teacher.id, { teacherId: undefined })).data;
    expect((await pay(waiting.reference)).status).toBe(200);
    expect(await owed()).toEqual({ NGN: total + price - Math.ceil(price * 0.5) });
    sql(`UPDATE registrations SET payment_status = 'refunded' WHERE reference = '${waiting.reference}'`);
    sql(`UPDATE payments SET status = 'refunded' WHERE reference = '${waiting.reference}'`);
    expect(await owed()).toEqual({ NGN: total });
    expect((await statements()).reduce((n, s) => n + s.gross, 0)).toBe(price);

    // Pretend the first two lessons were in a month that is over
    const past = new Date(Date.now() - 45 * 86_400_000).toISOString();
    const month = monthOf(past);
    const ids = reg.sessions.slice(0, 2).map((s: any) => s.id as string);
    sql(`UPDATE lesson_sessions SET scheduled_start = '${past}', scheduled_end = '${past}' WHERE id IN ('${ids.join("','")}')`);
    const withdraw = (m = month) => teacher.t("POST", "/withdraw", { month: m, currency: "NGN" });
    const tick = (id: string, completed = true) =>
      call(app, "PATCH", `/api/account/sessions/${id}/toggle`, { completed }, student);

    expect((await withdraw()).data.error).toContain("bank details");
    await teacher.t("PUT", "/bank", BANK);
    await tick(ids[0]!);
    expect((await withdraw()).data.error).toContain("1 lesson in this month is not marked");
    expect((await teacher.t("POST", `/lessons/${ids[1]}/remind`)).status).toBe(200);
    expect((await teacher.t("POST", `/lessons/${ids[1]}/remind`)).status).toBe(429);
    await tick(ids[1]!);
    const open = (await statements()).find((s) => s.status === "open");
    expect((await withdraw(open.month)).status).toBe(409);

    const tries = await Promise.all([withdraw(), withdraw()]);
    expect(tries.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await tick(ids[0]!, false)).status).toBe(409);

    const money = (await call(app, "GET", "/api/admin/money", undefined, admin)).data;
    const asked = money.statements.find((s: any) => s.status === "requested");
    expect(asked.payout.accountNumber).toBe(BANK.accountNumber);
    expect(money.income[0].courses).toBe(price);
    const settle = (status: string) =>
      call(app, "PATCH", `/api/admin/payouts/${asked.payout.id}`, { status }, admin);
    expect((await settle("failed")).status).toBe(200);
    expect((await withdraw()).status).toBe(200);
    expect((await settle("paid")).status).toBe(200);
    expect(await owed()).toEqual({ NGN: total - asked.net });
    expect((await settle("paid")).status).toBe(409);
    expect((await withdraw()).status).toBe(409);
    expect((await call(app, "DELETE", `/api/admin/teachers/${teacher.id}`, undefined, admin)).status).toBe(409);

    // Another teacher takes over: taught lessons stay with whoever taught them
    const next = await addTeacher("bayo@example.com");
    await approve(next.id);
    await call(app, "PATCH", `/api/admin/registrations/${reg.id}`, { assignedTeacherId: next.id }, admin);
    expect((await statements()).map((s) => s.month)).toEqual([month]);
    const rate = (rating: number) =>
      call(app, "PUT", `/api/account/registrations/${reg.id}/review`, { rating, comment: "Patient." }, student);
    await rate(3);
    expect((await rate(5)).status).toBe(200);
    const seen = (await call(app, "GET", "/api/bootstrap")).data.faculty.find((f: any) => f.id === next.id);
    expect(seen).toMatchObject({ rating: 5, reviews: 1 });
    expect((await call(app, "GET", "/api/admin/money", undefined, student)).status).toBe(403);
  });
});
