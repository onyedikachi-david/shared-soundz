import { and, eq, inArray, lt } from "drizzle-orm";
import {
  enquiries,
  hashPassword,
  lessonSessions,
  LOCKED_PASSWORD_HASH,
  orders,
  passwordMatches,
  payments,
  products,
  registrations,
  sessions,
  teacherApplications,
  teachers,
  users,
  type SharedSoundzDb,
} from "@shared-soundz/db";
import { createSession, SESSION_COOKIE_NAME } from "./auth.ts";

type Env = Record<string, string | undefined>;
type Send = (request: Request) => Response | Promise<Response>;

const DAY_MS = 86_400_000;
const ADMIN_EMAIL = "admin@sharedsoundz.com";
const PEOPLE = {
  parent: "Sade Balogun",
  student: "Emeka Obi",
  waiting: "Chidi Eze",
  unpaid: "Grace Udo",
  finished: "Kemi Ojo",
  new: "Amaka Obi",
  teacher: "Ngozi Eze",
  teacher2: "Bayo Akin",
  teacher3: "Halima Sani",
} as const;
type Person = keyof typeof PEOPLE;
const emailOf = (key: Person) => `${key}@example.com`;
const SAMPLE_PEOPLE = Object.keys(PEOPLE) as Person[];
const TEST_EMAILS = [ADMIN_EMAIL, ...SAMPLE_PEOPLE.map(emailOf)];
const LAST_SAMPLE = "app_test_1";

/** Only wrangler.jsonc's preview settings turn this on. A live payment key always turns it off. */
export const isTestSite = (env: Env = process.env) =>
  env.TEST_SITE === "true" && !env.BACHS_API_KEY?.trim().startsWith("sk_live_");

/**
 * Fills an empty test site with sample people, bookings and orders, and gives every test account
 * the password in TEST_PASSWORD. Without one, those accounts stay locked.
 */
export async function prepareTestSite(db: SharedSoundzDb, send: Send, env: Env = process.env) {
  if (!isTestSite(env)) return;
  // This record is added last, so it proves that the rest is there
  const [complete] = await db
    .select({ id: teacherApplications.id })
    .from(teacherApplications)
    .where(eq(teacherApplications.id, LAST_SAMPLE));
  if (!complete) {
    // Sample bookings must not open real checkouts or send emails
    const saved = {
      BACHS_API_KEY: env.BACHS_API_KEY,
      BREVO_API_KEY: env.BREVO_API_KEY,
      SMTP_HOST: env.SMTP_HOST,
    };
    for (const name of Object.keys(saved)) delete env[name];
    try {
      await removeSamples(db);
      await addSamples(db, send);
    } catch (error) {
      console.error("[test site] The sample data is incomplete.", error);
    } finally {
      for (const [name, value] of Object.entries(saved)) if (value !== undefined) env[name] = value;
    }
  }
  await setTestPassword(db, env.TEST_PASSWORD?.trim() ?? "");
}

async function setTestPassword(db: SharedSoundzDb, password: string) {
  const usable = password.length >= 12;
  if (!usable) console.warn("[test site] Set TEST_PASSWORD (at least 12 characters) to sign in.");
  const accounts = await db.select().from(users).where(inArray(users.email, TEST_EMAILS));
  const first = accounts[0]?.passwordHash ?? "";
  const same = accounts.every((a) => a.passwordHash === first);
  if (same && (usable ? await passwordMatches(password, first) : first === LOCKED_PASSWORD_HASH)) return;
  await db
    .update(users)
    .set({ passwordHash: usable ? await hashPassword(password) : LOCKED_PASSWORD_HASH })
    .where(inArray(users.email, TEST_EMAILS));
  await db.delete(sessions).where(inArray(sessions.userId, accounts.map((a) => a.id)));
}

/** Clears what an interrupted start left behind. */
async function removeSamples(db: SharedSoundzDb) {
  const emails = SAMPLE_PEOPLE.map(emailOf);
  await db.delete(registrations).where(inArray(registrations.email, emails));
  await db.delete(orders).where(inArray(orders.email, emails));
  await db.delete(payments).where(inArray(payments.customerEmail, emails));
  await db.delete(teachers).where(inArray(teachers.email, emails));
  await db.delete(users).where(inArray(users.email, emails));
  await db.delete(enquiries).where(eq(enquiries.id, "enq_test_1"));
}

async function addSamples(db: SharedSoundzDb, send: Send) {
  const now = new Date().toISOString();
  const contact = { phone: "+234 809 000 0000", country: "Nigeria", timezone: "Africa/Lagos" };

  for (const [key, name] of Object.entries(PEOPLE) as Array<[Person, string]>) {
    await db.insert(users).values({
      ...contact,
      id: `usr_test_${key}`,
      name,
      email: emailOf(key),
      passwordHash: LOCKED_PASSWORD_HASH,
      role: key.startsWith("teacher") ? "teacher" : "student",
      emailVerified: true,
      createdAt: now,
    });
  }

  const cookies = new Map<string, string>();
  const call = async (who: Person | "admin" | null, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (who) {
      if (!cookies.has(who)) {
        const [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, who === "admin" ? ADMIN_EMAIL : emailOf(who)));
        const session = await createSession(db, user!.id, user!.passwordHash);
        cookies.set(who, `${SESSION_COOKIE_NAME}=${session!.token}`);
      }
      headers.cookie = cookies.get(who)!;
    }
    const response = await send(
      new Request(`http://test.site${path}`, { method, headers, body: JSON.stringify(body) }),
    );
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return (await response.json()) as Record<string, any>;
  };

  // Teachers: two that can be booked, and one waiting for approval
  const hours = (days: number[], times: number[]) =>
    JSON.stringify(days.flatMap((day) => times.map((time) => `${day}-${time}`)));
  const teacher = (key: Person, more: Partial<typeof teachers.$inferInsert>) =>
    db.insert(teachers).values({
      ...contact,
      id: `tch_test_${key}`,
      userId: `usr_test_${key}`,
      fullName: PEOPLE[key],
      email: emailOf(key),
      instrumentSpecialisation: "Piano",
      instruments: '["piano"]',
      qualifications: "",
      biography: "",
      photoUrl: "/images/piano-lessons.jpg",
      meetingUrl: "https://meet.google.com/abc-defg-hij",
      createdAt: now,
      ...more,
    });
  await teacher("teacher", {
    qualifications: "BA Music, ABRSM Grade 8",
    biography: "I have taught piano to children and adults in Lagos for nine years.",
    availability: hours([1, 2, 3, 4, 5], [16, 17, 18, 19]),
    bankName: "Guaranty Trust Bank",
    bankCode: "058",
    accountNumber: "0123456789",
    accountName: "NGOZI EZE",
  });
  await teacher("teacher2", {
    instrumentSpecialisation: "Piano, Violin",
    instruments: '["piano","violin"]',
    qualifications: "MUSON Diploma",
    biography: "I play in a church orchestra and prepare students for their first exam.",
    photoUrl: "/images/violin-lessons.jpg",
    availability: hours([1, 2, 3, 4, 6], [9, 10, 11, 17, 18]),
  });
  await teacher("teacher3", {
    instrumentSpecialisation: "Violin",
    instruments: '["violin"]',
    qualifications: "Trinity Grade 7",
    biography: "I teach young beginners with short songs from the first lesson.",
    photoUrl: "/images/violin-lessons.jpg",
    availability: hours([1, 3], [15, 16]),
    reviewStatus: "submitted",
  });

  // Bookings, made the way a family makes them
  const book = async (key: Person, days: string, time: string, by?: Person, programmeId = "prog_piano_beginner") => {
    const made = await call(key, "POST", "/api/registrations", {
      ...contact,
      programmeId,
      fullName: PEOPLE[key],
      email: emailOf(key),
      previousExperience: "Complete beginner",
      preferredDays: days,
      preferredTime: time,
      currency: "NGN",
      ...(by && { teacherId: `tch_test_${by}` }),
    });
    return { id: made.registrationId as string, reference: made.reference as string };
  };
  const pay = (reference: string) => call(null, "POST", "/api/payments/verify", { reference });
  /** Moves a paid course into the past, so that it has lessons already taught. */
  const started = async (course: { id: string; reference: string }, weeksAgo: number) => {
    const earlier = (iso: string) => new Date(Date.parse(iso) - weeksAgo * 7 * DAY_MS).toISOString();
    const lessons = await db
      .select()
      .from(lessonSessions)
      .where(eq(lessonSessions.registrationId, course.id));
    for (const { id, scheduledStart, scheduledEnd } of lessons) {
      await db
        .update(lessonSessions)
        .set({ scheduledStart: earlier(scheduledStart), scheduledEnd: earlier(scheduledEnd) })
        .where(eq(lessonSessions.id, id));
    }
    const paidAt = earlier(now);
    await db.update(registrations).set({ createdAt: paidAt }).where(eq(registrations.id, course.id));
    await db
      .update(payments)
      .set({ createdAt: paidAt, verifiedAt: paidAt })
      .where(eq(payments.reference, course.reference));
    await db
      .update(lessonSessions)
      .set({ studentMarkedDone: true, studentMarkedAt: now })
      .where(and(eq(lessonSessions.registrationId, course.id), lt(lessonSessions.scheduledEnd, now)));
    return lessons.filter((l) => earlier(l.scheduledEnd) < now).sort((a, b) => a.sessionNumber - b.sessionNumber);
  };

  const parent = await book("parent", "Tuesday and Thursday", "5:00 PM", "teacher");
  await pay(parent.reference);
  await started(parent, 6);
  await call("parent", "PUT", `/api/account/registrations/${parent.id}/review`, {
    rating: 5,
    comment: "Patient, and my daughter looks forward to every lesson.",
  });

  const student = await book("student", "Tuesday and Thursday", "6:00 PM", "teacher2");
  await pay(student.reference);
  const taught = await started(student, 6);
  // One lesson is left for the student to confirm
  await db
    .update(lessonSessions)
    .set({ studentMarkedDone: false, studentMarkedAt: null })
    .where(eq(lessonSessions.id, taught.at(-1)!.id));

  const finished = await book("finished", "Monday and Wednesday", "5:00 PM", "teacher2", "prog_violin_beginner");
  await pay(finished.reference);
  await started(finished, 14);
  await call("admin", "PATCH", `/api/admin/registrations/${finished.id}`, { enrolmentStatus: "completed" });

  await pay((await book("waiting", "Monday and Wednesday", "7:00 PM")).reference);
  await book("unpaid", "Monday and Friday", "6:00 PM", "teacher");

  // Store orders, a message and a CV
  const { shippingZones } = await call(null, "GET", "/api/bootstrap");
  const [cheapest, next] = await db.select().from(products).orderBy(products.priceNgn).limit(2);
  for (const [key, product, orderStatus] of [
    ["parent", cheapest!, "shipped"],
    ["student", next!, null],
  ] as const) {
    const order = await call(key, "POST", "/api/orders", {
      ...contact,
      customerName: PEOPLE[key],
      email: emailOf(key),
      address: "12 Allen Avenue",
      city: "Ikeja",
      state: "Lagos",
      shippingZone: shippingZones[0].id,
      currency: "NGN",
      items: [{ productId: product.id, quantity: 1 }],
    });
    await pay(order.reference);
    if (orderStatus) await call("admin", "PATCH", `/api/admin/orders/${order.orderId}`, { orderStatus });
  }
  await db.insert(enquiries).values({
    id: "enq_test_1",
    fullName: "Uche Nnadi",
    email: "uche@example.com",
    phone: "",
    subject: "Violin size for a child",
    message: "What size violin should I buy for my seven year old?",
    createdAt: now,
  });
  await db.insert(teacherApplications).values({
    ...contact,
    id: LAST_SAMPLE,
    fullName: "Daniel Okoro",
    email: "daniel@example.com",
    instrumentSpecialisation: "Violin",
    teachingExperience: "5 years of private and online teaching",
    educationalQualifications: "BA Music",
    musicCertifications: "ABRSM Grade 8",
    biography: "I teach beginners and exam students.",
    cvUrl: "",
    cvFilename: "sample-cv.pdf",
    createdAt: now,
    updatedAt: now,
  });
}
