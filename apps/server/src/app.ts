import { cors } from "@elysia/cors";
import { openapi } from "@elysia/openapi";
import { and, asc, desc, eq, gt, isNull, ne, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import {
  answerFromKnowledgeBase,
  formatMoney,
  generatePaymentReference,
  getShippingZone,
  PRODUCT_CATEGORIES,
  SHIPPING_ZONES,
  slugify,
  type Currency,
  type PaymentProvider,
} from "@shared-soundz/core";
import {
  emailLogs,
  enquiries,
  faqs,
  hashPassword,
  lessonSessions,
  orders,
  passwordMatches,
  payments,
  paymentWebhookEvents,
  payouts,
  products,
  programmes,
  registrations,
  sessions,
  siteSettings,
  teacherApplications,
  teacherReviews,
  teachers,
  users,
  type SharedSoundzDb,
} from "@shared-soundz/db";
import {
  confirmEmailVerification,
  createEmailVerification,
  createSession,
  deleteSession,
  getSessionUser,
  ownsRecord,
  SESSION_COOKIE_NAME,
} from "./services/auth.ts";
import {
  parseBachsCheckoutCompletedEvent,
  parseBachsCollectionFailedEvent,
  parseBachsCollectionSucceededEvent,
  parseBachsRefundPaidEvent,
  verifyBachsWebhookSignature,
} from "./services/bachs.ts";
import { getAdminNotificationEmail, sendAndLogEmail } from "./services/email.ts";
import {
  findLesson,
  findOverlap,
  formatLessonTime,
  moveLesson,
  parseNewStart,
} from "./services/lesson-moves.ts";
import {
  isWithdrawn,
  monthOf,
  PLATFORM_PERCENT_KEY,
  owedToTeachers,
  platformPercent,
  teacherStatements,
} from "./services/earnings.ts";
import {
  busyTimes,
  findTeacherClash,
  HOLD_MS,
  lessonTimesError,
  openSlots,
  releaseHolds,
  sameTimes,
  slotsOf,
} from "./services/lesson-times.ts";
import {
  ensureSessionsForRegistration,
  isValidTimeZone,
  programmeSchedule,
  syncGoogleMeetSessionDuration,
} from "./services/meet.ts";
import {
  BachsApiError,
  createPaymentService,
  PaymentsUnavailableError,
  type BachsRuntimeConfig,
} from "./services/payments.ts";
import { createPayoutService } from "./services/payouts.ts";
import { createRateLimiter, resolveClientIp } from "./services/rate-limit.ts";
import {
  instrumentsOf,
  isBookable,
  latestReviews,
  missingFromProfile,
  ratings,
  reassignLessons,
  tellTeacher,
} from "./services/teachers.ts";
import { isTestSite } from "./services/test-site.ts";
import { saveUploadedFile, type FileStore } from "./services/uploads.ts";
import { teacherRoutes } from "./teacher-routes.ts";

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Any names with text values. Elysia 2.0.0-rc.13 cannot precompile t.Record for Cloudflare. */
const textMap = t.Object({}, { additionalProperties: t.String() });

function parseJsonRecord(raw: string): Record<string, string> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function serializeProgramme(row: typeof programmes.$inferSelect) {
  return {
    ...row,
    learningObjectives: parseJsonArray(row.learningObjectives),
    benefits: parseJsonArray(row.benefits),
    requirements: parseJsonArray(row.requirements),
  };
}

function serializeProduct(row: typeof products.$inferSelect) {
  return {
    ...row,
    specifications: parseJsonRecord(row.specifications),
    images: parseJsonArray(row.images),
  };
}

async function getSettingsMap(db: SharedSoundzDb): Promise<Record<string, string>> {
  const rows = await db.select().from(siteSettings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

/** Where a host keeps the site's records and uploads. */
export interface Backend {
  db: SharedSoundzDb;
  files: FileStore;
  /** A copy of the records to download, or null when there is nothing to copy. */
  backup(): Promise<{ data: Uint8Array | string; extension: "db" | "sql" } | null>;
}

export interface AppOptions {
  /** Turns off demo accounts and test payments, and marks session cookies Secure. */
  production?: boolean;
  bachs?: BachsRuntimeConfig;
}

/** The API. It must not touch Bun or the disk, because it also runs on Cloudflare. */
export function buildApp({ db, files, backup }: Backend, options: AppOptions = {}) {
  const production = options.production ?? false;
  const paymentService = createPaymentService({
    allowSandbox: !production || process.env.ALLOW_SANDBOX_PAYMENTS === "true",
    ...options.bachs,
  });
  const payoutService = createPayoutService({
    db,
    appUrl: (process.env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, ""),
    getApi: paymentService.getApi,
  });
  const loginLimiter = createRateLimiter(db, { name: "login", max: 8, windowMs: 15 * 60_000 });
  const verificationEmailLimiter = createRateLimiter(db, { name: "verify-email", max: 3, windowMs: 15 * 60_000 });
  const trustProxy =
    process.env.TRUST_PROXY === "true" || Boolean(process.env.K_SERVICE || process.env.VERCEL);
  const sessionCookie = (token: string) => ({
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: production,
    path: "/",
    maxAge: 14 * 86400,
  });

  const appUrl = (process.env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, "");

  const openMoveRequests = () =>
    db
      .select({ registrationId: lessonSessions.registrationId })
      .from(lessonSessions)
      .innerJoin(registrations, eq(registrations.id, lessonSessions.registrationId))
      .where(
        and(ne(lessonSessions.requestedStart, ""), ne(registrations.enrolmentStatus, "cancelled")),
      );

  const findEnrolment = async (id: string) => {
    const [row] = await db
      .select({ reg: registrations, prog: programmes })
      .from(registrations)
      .leftJoin(programmes, eq(programmes.id, registrations.programmeId))
      .where(eq(registrations.id, id))
      .limit(1);
    return row ? { reg: row.reg, prog: row.prog ?? undefined } : undefined;
  };

  /** Books the term at the agreed times, unless the teacher is taken or it was already booked. */
  const approveLessonTimes = async (
    reg: typeof registrations.$inferSelect,
    prog: typeof programmes.$inferSelect | undefined,
    teacher: typeof teachers.$inferSelect,
    times: { days: string; time: string },
  ): Promise<{ error: string } | { lessons: Array<typeof lessonSessions.$inferSelect> }> => {
    const agreed = {
      ...reg,
      preferredDays: times.days,
      preferredTime: times.time,
      assignedTeacherId: teacher.id,
      scheduleStatus: "approved",
    };
    const clash = await findTeacherClash(db, agreed, prog, teacher.id);
    if (clash) return { error: clashMessage(teacher.fullName, clash) };
    const claimed = await db
      .update(registrations)
      .set({
        preferredDays: agreed.preferredDays,
        preferredTime: agreed.preferredTime,
        assignedTeacherId: teacher.id,
        scheduleStatus: "approved",
        proposedDays: "",
        proposedTime: "",
        scheduleNote: "",
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(registrations.id, reg.id), ne(registrations.scheduleStatus, "approved")))
      .returning({ id: registrations.id });
    if (claimed.length === 0) return { error: "These lesson times are already approved." };
    const lessons = await ensureSessionsForRegistration(db, agreed, prog, teacher.meetingUrl);
    const first = lessons[0];
    await tellTeacher(db, teacher.id, {
      appUrl,
      subject: `New student: ${reg.fullName}`,
      message: `${reg.fullName} booked you for ${reg.tier} ${reg.instrument}, ${times.days} at ${times.time} (${reg.timezone}).`,
      details: first && `First lesson: ${formatLessonTime(first.scheduledStart, teacher.timezone)}`,
    });
    return { lessons };
  };

  const newBookingError = "Those times have just been taken. Please choose others.";

  /** Books the teacher and times chosen before paying. False when the school has to step in. */
  const bookChosenTeacher = async (reg: typeof registrations.$inferSelect): Promise<boolean> => {
    if (!reg.assignedTeacherId || reg.scheduleStatus !== "requested") return false;
    // A late payment can arrive after the hold ended, so take it again before looking for a clash
    await db
      .update(registrations)
      .set({ holdUntil: new Date(Date.now() + HOLD_MS).toISOString() })
      .where(eq(registrations.id, reg.id));
    try {
      const [teacher] = await db
        .select()
        .from(teachers)
        .where(eq(teachers.id, reg.assignedTeacherId))
        .limit(1);
      const found = await findEnrolment(reg.id);
      if (!teacher || !isBookable(teacher) || !found) return false;
      const times = { days: reg.preferredDays, time: reg.preferredTime };
      return "lessons" in (await approveLessonTimes(found.reg, found.prog, teacher, times));
    } finally {
      await db.update(registrations).set({ holdUntil: "" }).where(eq(registrations.id, reg.id));
    }
  };

  const clashMessage = (teacherName: string, clash: { studentName: string; start: string }) =>
    `${teacherName} already teaches ${clash.studentName} at that time (${new Date(clash.start).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" })}, Lagos time).`;

  const sendVerificationEmail = async (user: { id: string; name: string; email: string }) => {
    const token = await createEmailVerification(db, user.id);
    return sendAndLogEmail(db, {
      recipient: user.email,
      subject: "Confirm your email — Shared Soundz Musical Consult",
      body: `Hello ${user.name},\n\nConfirm your email address to see lessons and orders placed with it. Open this link in the browser where you are signed in (it expires in 24 hours):\n\n${appUrl}/account?verify=${token}\n\nIf you did not create this account, ignore this email.\n\nShared Soundz Musical Consult`,
      kind: "email_verification",
    });
  };

  const resolveUser = async (cookieVal: unknown) => {
    const token = typeof cookieVal === "string" ? cookieVal : undefined;
    return getSessionUser(db, token);
  };

  type PaymentRow = typeof payments.$inferSelect;

  const findPaymentByCheckoutOrReference = async (input: {
    providerCheckoutId?: string | null;
    reference?: string | null;
  }): Promise<PaymentRow | undefined> => {
    if (input.providerCheckoutId) {
      const byCheckout = await db
        .select()
        .from(payments)
        .where(eq(payments.providerCheckoutId, input.providerCheckoutId))
        .limit(1);
      if (byCheckout[0]) return byCheckout[0];
    }
    if (input.reference) {
      const byRef = await db
        .select()
        .from(payments)
        .where(eq(payments.reference, input.reference))
        .limit(1);
      if (byRef[0]) return byRef[0];
    }
    return undefined;
  };

  const buildPaymentDetails = async (payment: PaymentRow) => {
    if (payment.kind === "registration") {
      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.id, payment.entityId))
        .limit(1);
      const reg = regRows[0];
      const progRows = reg
        ? await db
            .select()
            .from(programmes)
            .where(eq(programmes.id, reg.programmeId))
            .limit(1)
        : [];
      const prog = progRows[0];
      const [teacher] =
        reg?.assignedTeacherId && reg.scheduleStatus === "approved"
          ? await db.select().from(teachers).where(eq(teachers.id, reg.assignedTeacherId)).limit(1)
          : [];
      return {
        teacherName: teacher?.fullName ?? "",
        email: payment.customerEmail,
        programmeTitle: prog?.title ?? `${reg?.instrument ?? ""} ${reg?.tier ?? ""}`.trim(),
        preferredDays: reg?.preferredDays ?? "",
        preferredTime: reg?.preferredTime ?? "",
        timezone: reg?.timezone ?? "",
      };
    }

    const ordRows = await db
      .select()
      .from(orders)
      .where(eq(orders.id, payment.entityId))
      .limit(1);
    const ord = ordRows[0];
    const zone = ord ? getShippingZone(ord.shippingZone) : SHIPPING_ZONES[0];
    return {
      email: payment.customerEmail,
      shippingLabel: zone.label,
      shippingEta: zone.eta,
    };
  };

  const markPaymentFailed = async (payment: PaymentRow) => {
    const now = new Date().toISOString();
    const updated = await db
      .update(payments)
      .set({ status: "failed" })
      .where(and(eq(payments.id, payment.id), eq(payments.status, "pending")))
      .returning({ id: payments.id });

    if (updated.length === 0) return false;

    if (payment.kind === "registration") {
      await db
        .update(registrations)
        .set({ paymentStatus: "failed", updatedAt: now })
        .where(
          and(
            eq(registrations.id, payment.entityId),
            ne(registrations.paymentStatus, "paid"),
          ),
        );
    } else if (payment.kind === "order") {
      await db
        .update(orders)
        .set({ paymentStatus: "failed", updatedAt: now })
        .where(
          and(eq(orders.id, payment.entityId), ne(orders.paymentStatus, "paid")),
        );
    }
    return true;
  };

  const fulfillVerifiedPayment = async (
    payment: PaymentRow,
    gatewayReference: string,
  ): Promise<{ alreadyVerified: boolean }> => {
    const now = new Date().toISOString();
    const updated = await db
      .update(payments)
      .set({
        status: "paid",
        gatewayReference,
        verifiedAt: now,
      })
      .where(and(eq(payments.id, payment.id), ne(payments.status, "paid")))
      .returning({ id: payments.id });

    if (updated.length === 0) {
      return { alreadyVerified: true };
    }

    const formattedAmount = formatMoney(payment.amount, payment.currency as Currency);
    const adminEmail = getAdminNotificationEmail();

    if (payment.kind === "registration") {
      await db
        .update(registrations)
        .set({
          paymentStatus: "paid",
          enrolmentStatus: "confirmed",
          platformPercent: await platformPercent(db),
          updatedAt: now,
        })
        .where(eq(registrations.id, payment.entityId));

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.id, payment.entityId))
        .limit(1);
      const reg = regRows[0];
      const booked = reg ? await bookChosenTeacher(reg) : false;
      const nextStep = booked
        ? "Your teacher and lesson times are booked."
        : "We are now matching you with a teacher who is free at those times. We will email you once they are confirmed, or suggest other times if they are not possible.";

      await sendAndLogEmail(db, {
        recipient: payment.customerEmail,
        subject: `Payment Received — Shared Soundz Musical Consult (${payment.reference})`,
        body: `Hello ${payment.customerName},\n\nYour online music lesson registration and payment of ${formattedAmount} have been received.\n\nTransaction Reference: ${payment.reference}\nInstrument: ${reg?.instrument ?? ""}\nProgramme: ${reg?.tier ?? ""}\nLesson times: ${reg?.preferredDays ?? ""} (${reg?.preferredTime ?? ""}, ${reg?.timezone ?? ""})\n\n${nextStep}\n\nSee your timetable at ${appUrl}/account.\n\nWarm regards,\nShared Soundz Musical Consult — Enriching lives with soundz`,
        kind: "registration_confirmed",
      });

      await sendAndLogEmail(db, {
        recipient: adminEmail,
        subject: `New Paid Student Registration: ${payment.customerName} (${payment.reference})`,
        body: `A new student enrolment has been paid. ${booked ? "The teacher and lesson times they chose are booked, so there is nothing to do." : `Approve the lesson times, or suggest others, at ${appUrl}/admin under Online Academy, Enrolments.`}\n\nStudent: ${payment.customerName} (${payment.customerEmail})\nInstrument: ${reg?.instrument ?? ""} — ${reg?.tier ?? ""}\nAmount: ${formattedAmount}\nReference: ${payment.reference}\nLesson times requested: ${reg?.preferredDays ?? ""} at ${reg?.preferredTime ?? ""}\nCountry / Timezone: ${reg?.country ?? ""} / ${reg?.timezone ?? ""}`,
        kind: "admin_new_registration",
      });
    } else if (payment.kind === "order") {
      const ordRows = await db
        .select()
        .from(orders)
        .where(eq(orders.id, payment.entityId))
        .limit(1);
      const ord = ordRows[0];

      await db
        .update(orders)
        .set({
          paymentStatus: "paid",
          orderStatus: "paid",
          updatedAt: now,
        })
        .where(eq(orders.id, payment.entityId));

      // Decrement product stock safely
      if (ord) {
        try {
          const items = JSON.parse(ord.items) as Array<{
            productId: string;
            quantity: number;
          }>;
          for (const item of items) {
            const pRows = await db
              .select()
              .from(products)
              .where(eq(products.id, item.productId))
              .limit(1);
            const prod = pRows[0];
            if (prod) {
              await db
                .update(products)
                .set({
                  stock: Math.max(0, prod.stock - item.quantity),
                  updatedAt: now,
                })
                .where(eq(products.id, prod.id));
            }
          }
        } catch {
          // Ignore malformed items JSON
        }
      }

      await sendAndLogEmail(db, {
        recipient: payment.customerEmail,
        subject: `Order Confirmed — Shared Soundz Music Store (${payment.reference})`,
        body: `Hello ${payment.customerName},\n\nThank you for shopping with Shared Soundz Music Store! Your payment of ${formattedAmount} is confirmed.\n\nOrder Reference: ${payment.reference}\nDelivery Destination: ${ord?.city ?? ""}, ${ord?.state ?? ""}, ${ord?.country ?? ""}\n\nOur technicians will inspect your order and send dispatch tracking details shortly.\n\nShared Soundz Musical Consult`,
        kind: "order_confirmed",
      });

      await sendAndLogEmail(db, {
        recipient: adminEmail,
        subject: `New Paid Store Order: ${payment.customerName} (${payment.reference})`,
        body: `A new Music Store order has been paid.\n\nCustomer: ${payment.customerName} (${payment.customerEmail})\nTotal: ${formattedAmount}\nReference: ${payment.reference}\nDelivery: ${ord?.address ?? ""}, ${ord?.city ?? ""}, ${ord?.country ?? ""}`,
        kind: "admin_new_order",
      });
    }

    return { alreadyVerified: false };
  };

  const app = new Elysia({ name: "shared-soundz-api" })
    .use(
      cors({
        origin: true,
        credentials: true,
      }),
    )
    .use(
      openapi({
        path: "/openapi",
        documentation: {
          info: {
            title: "Shared Soundz Musical Consult API",
            version: "1.0.0",
            description:
              "Integrated Online Music Academy, Musical Instruments Store, Educator Recruitment, and Administrator Dashboard API.",
          },
        },
      }),
    )
    // Uptime monitors often send HEAD, which Elysia 2 no longer answers from GET
    .head("/healthz", () => new Response())
    .get("/healthz", () => ({
      ok: true,
      service: "shared-soundz",
      timestamp: new Date().toISOString(),
    }))

    // Serve uploaded files (product images; CVs are admin-only via dedicated route)
    .get("/uploads/products/:filename", async ({ params, set, status }) => {
      const file = await files.read("products", params.filename);
      if (!file) return status(404, { error: "File not found" });
      // Names are unique to each upload, so a copy never goes stale
      set.headers["cache-control"] = "public, max-age=31536000, immutable";
      return file;
    })

    // -------------------------------------------------------------------------
    // AUTHENTICATION (Admin & Student / Customer Account)
    // -------------------------------------------------------------------------
    .get("/api/auth/me", async ({ cookie }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      return { user };
    })
    .post("/api/auth/register", {
      body: t.Object({
        name: t.String({ minLength: 2, maxLength: 120 }),
        email: t.String({ format: "email" }),
        password: t.String({ minLength: 8, maxLength: 128 }),
        phone: t.Optional(t.String()),
        country: t.Optional(t.String()),
        timezone: t.Optional(t.String()),
        role: t.Optional(t.Union([t.Literal("student"), t.Literal("teacher")])),
      }),
    }, async ({ body, cookie, status }) => {
      const role = body.role ?? "student";
      const email = body.email.trim().toLowerCase();
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing.length > 0) {
        return status(409, { error: "An account with this email already exists." });
      }

      const askedZone = body.timezone?.trim() ?? "";
      const timezone = isValidTimeZone(askedZone) ? askedZone : "Africa/Lagos";
      const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
      const passwordHash = await hashPassword(body.password);
      const now = new Date().toISOString();
      await db.insert(users).values({
        id,
        name: body.name.trim(),
        email,
        passwordHash,
        role,
        phone: body.phone?.trim() ?? "",
        country: body.country?.trim() ?? "",
        timezone,
        createdAt: now,
      });

      const session = await createSession(db, id, passwordHash);
      if (session) cookie[SESSION_COOKIE_NAME]?.set(sessionCookie(session.token));

      return {
        user: {
          id,
          name: body.name.trim(),
          email,
          role,
          phone: body.phone?.trim() ?? "",
          country: body.country?.trim() ?? "",
          timezone,
          emailVerified: false,
        },
      };
    })
    .post("/api/auth/login", {
      body: t.Object({
        email: t.String({ format: "email" }),
        password: t.String({ minLength: 1 }),
      }),
    }, async ({ body, cookie, status, request, server, set }) => {
      const email = body.email.trim().toLowerCase();
      const clientIp = resolveClientIp(
        request.headers.get("x-forwarded-for"),
        server?.requestIP(request)?.address,
        trustProxy,
      );
      const limitKey = `${clientIp}|${email}`;
      // Counted before the slow hash check so parallel guesses cannot slip past the limit
      const retryAfter = await loginLimiter.take(limitKey);
      if (retryAfter > 0) {
        set.headers["retry-after"] = String(retryAfter);
        return status(429, {
          error: `Too many sign-in attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
        });
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const user = rows[0];
      if (!user) {
        return status(401, { error: "Invalid email or password." });
      }

      const valid = await passwordMatches(body.password, user.passwordHash);
      if (!valid) {
        return status(401, { error: "Invalid email or password." });
      }
      const session = await createSession(db, user.id, user.passwordHash);
      if (!session) return status(401, { error: "Invalid email or password." });
      await loginLimiter.reset(limitKey);
      cookie[SESSION_COOKIE_NAME]?.set(sessionCookie(session.token));

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          phone: user.phone,
          country: user.country,
          timezone: user.timezone,
          emailVerified: user.emailVerified,
        },
      };
    })
    .post("/api/auth/change-password", {
      body: t.Object({
        currentPassword: t.String({ minLength: 1, maxLength: 128 }),
        newPassword: t.String({ minLength: 12, maxLength: 128 }),
      }),
    }, async ({ body, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });
      const limitKey = `change-password|${user.id}`;
      if ((await loginLimiter.take(limitKey)) > 0) {
        return status(429, { error: "Too many attempts. Please try again later." });
      }

      const [row] = await db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1);
      if (!row || !(await passwordMatches(body.currentPassword, row.passwordHash))) {
        return status(400, { error: "Your current password is incorrect." });
      }
      await loginLimiter.reset(limitKey);

      const passwordHash = await hashPassword(body.newPassword);
      await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));
      // Sign out every other device, then keep this one signed in
      await db.delete(sessions).where(eq(sessions.userId, user.id));
      const session = await createSession(db, user.id, passwordHash);
      if (session) cookie[SESSION_COOKIE_NAME]?.set(sessionCookie(session.token));
      return { ok: true };
    })
    .post("/api/auth/send-verification", async ({ cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });
      if (user.emailVerified) return { ok: true };
      if ((await verificationEmailLimiter.take(user.id)) > 0) {
        return status(429, { error: "Please wait a few minutes before requesting another email." });
      }
      const sent = await sendVerificationEmail(user);
      if (production && sent.status !== "sent") {
        return status(503, {
          error: "We could not send the email right now. Please contact us for help.",
        });
      }
      return { ok: true };
    })
    .post("/api/auth/verify-email", { body: t.Object({ token: t.String({ minLength: 10, maxLength: 200 }) }) }, async ({ body, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Sign in first, then open the link again." });
      const result = await confirmEmailVerification(db, user.id, body.token);
      // Opening your own link a second time is fine; opening someone else's is not
      if (result === "other-account" || (result === "invalid" && !user.emailVerified)) {
        return status(400, {
          error: "This link has expired or belongs to a different account.",
        });
      }
      return { ok: true };
    })
    .post("/api/auth/logout", async ({ cookie }) => {
      const token =
        typeof cookie[SESSION_COOKIE_NAME]?.value === "string"
          ? cookie[SESSION_COOKIE_NAME].value
          : undefined;
      await deleteSession(db, token);
      cookie[SESSION_COOKIE_NAME]?.remove();
      return { ok: true };
    })

    // -------------------------------------------------------------------------
    // PUBLIC BOOTSTRAP, ACADEMY, STORE, CAREERS, CONTACT & AI ASSISTANT
    // -------------------------------------------------------------------------
    .get("/api/bootstrap", async () => {
      const [allSettings, progRows, prodRows, faqRows, teacherRows, rated] = await Promise.all([
        getSettingsMap(db),
        db
          .select()
          .from(programmes)
          .where(eq(programmes.active, true))
          .orderBy(asc(programmes.sortOrder)),
        db
          .select()
          .from(products)
          .where(eq(products.active, true))
          .orderBy(desc(products.featured), asc(products.name)),
        db
          .select()
          .from(faqs)
          .where(eq(faqs.active, true))
          .orderBy(asc(faqs.sortOrder)),
        db
          .select()
          .from(teachers)
          .where(and(eq(teachers.active, true), eq(teachers.reviewStatus, "approved"))),
        ratings(db),
      ]);
      const { [PLATFORM_PERCENT_KEY]: _private, ...settings } = allSettings;
      const known = [...new Set(progRows.map((p) => p.instrument.toLowerCase()))];

      return {
        testSite: isTestSite(),
        settings,
        programmes: progRows.map(serializeProgramme),
        products: prodRows.map(serializeProduct),
        categories: PRODUCT_CATEGORIES,
        shippingZones: SHIPPING_ZONES,
        faqs: faqRows,
        faculty: teacherRows.map((tr) => ({
          id: tr.id,
          fullName: tr.fullName,
          country: tr.country,
          instrumentSpecialisation: tr.instrumentSpecialisation,
          qualifications: tr.qualifications,
          biography: tr.biography,
          instruments: instrumentsOf(tr, known),
          photoUrl: tr.photoUrl,
          portfolioUrl: tr.portfolioUrl,
          bookable: isBookable(tr),
          rating: rated.get(tr.id)?.rating ?? null,
          reviews: rated.get(tr.id)?.reviews ?? 0,
        })),
      };
    })

    .get("/api/programmes", async () => {
      const rows = await db
        .select()
        .from(programmes)
        .where(eq(programmes.active, true))
        .orderBy(asc(programmes.sortOrder));
      return { programmes: rows.map(serializeProgramme) };
    })

    // Who can teach a course, and which weekly times each of them has left
    .get("/api/programmes/:id/teachers", {
      query: t.Object({ tz: t.String({ minLength: 2, maxLength: 80 }) }),
    }, async ({ params, query, cookie, status }) => {
      const [prog] = await db.select().from(programmes).where(eq(programmes.id, params.id)).limit(1);
      if (!prog?.active) return status(404, { error: "This course is not available." });
      if (!isValidTimeZone(query.tz)) return status(400, { error: "Please choose a valid time zone." });
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      const instrument = prog.instrument.toLowerCase();
      const able = (await db.select().from(teachers)).filter(
        (tr) => isBookable(tr) && instrumentsOf(tr, [instrument]).includes(instrument),
      );
      const [busy, reviews] = await Promise.all([
        busyTimes(db, { unpaidOf: user?.id }),
        latestReviews(db),
      ]);
      const open = openSlots(
        able.map((teacher) => ({ teacher, busy: busy.get(teacher.id) ?? [] })),
        prog,
        query.tz,
      );
      return {
        teachers: able.map((tr) => ({
          id: tr.id,
          open: open.get(tr.id) ?? [],
          reviews: reviews
            .filter((r) => r.teacherId === tr.id)
            .slice(0, 5)
            .map(({ teacherId: _id, ...r }) => r),
        })),
      };
    })

    // Student Registration (unpaid by default — NEVER marked confirmed until payment verified)
    .post("/api/registrations", {
      body: t.Object({
        programmeId: t.String({ minLength: 1 }),
        fullName: t.String({ minLength: 2, maxLength: 120 }),
        email: t.String({ format: "email" }),
        phone: t.String({ minLength: 6, maxLength: 40 }),
        country: t.String({ minLength: 2, maxLength: 80 }),
        timezone: t.String({ minLength: 2, maxLength: 80 }),
        previousExperience: t.String({ minLength: 2, maxLength: 100 }),
        preferredDays: t.String({ minLength: 2, maxLength: 120 }),
        preferredTime: t.String({ minLength: 2, maxLength: 120 }),
        additionalInfo: t.Optional(t.String({ maxLength: 1000 })),
        currency: t.Union([t.Literal("NGN"), t.Literal("USD")]),
        paymentProvider: t.Optional(t.Literal("bachs")),
        teacherId: t.Optional(t.String({ maxLength: 80 })),
      }),
    }, async ({ body, cookie, status }) => {
      const progRows = await db
        .select()
        .from(programmes)
        .where(eq(programmes.id, body.programmeId))
        .limit(1);
      const prog = progRows[0];
      if (!prog || !prog.active) {
        return status(404, { error: "Selected programme is not available." });
      }
      if (!isValidTimeZone(body.timezone.trim())) {
        return status(400, { error: "Please choose a valid time zone." });
      }

      const currentUser = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      const currency: Currency = body.currency === "USD" ? "USD" : "NGN";
      const amount = currency === "USD" ? prog.feeUsd : prog.feeNgn;
      const provider: PaymentProvider = "bachs";

      const id = `reg_${crypto.randomUUID().slice(0, 12)}`;
      const reference = generatePaymentReference("ACAD");
      const now = new Date().toISOString();

      const draft: typeof registrations.$inferInsert = {
        id,
        reference,
        userId: currentUser?.id ?? null,
        programmeId: prog.id,
        instrument: prog.instrument,
        tier: prog.tier,
        fullName: body.fullName.trim(),
        email: body.email.trim().toLowerCase(),
        phone: body.phone.trim(),
        country: body.country.trim(),
        timezone: body.timezone.trim(),
        previousExperience: body.previousExperience.trim(),
        preferredDays: body.preferredDays.trim(),
        preferredTime: body.preferredTime.trim(),
        additionalInfo: body.additionalInfo?.trim() ?? "",
        currency,
        amount,
        paymentStatus: "pending",
        enrolmentStatus: "awaiting_payment",
        createdAt: now,
        updatedAt: now,
      };

      if (body.teacherId) {
        if (!currentUser) return status(401, { error: "Please sign in to book a teacher." });
        const [teacher] = await db
          .select()
          .from(teachers)
          .where(eq(teachers.id, body.teacherId))
          .limit(1);
        const instrument = prog.instrument.toLowerCase();
        if (!teacher || !isBookable(teacher) || !instrumentsOf(teacher, [instrument]).includes(instrument)) {
          return status(409, { error: "This teacher is no longer taking students for this course." });
        }
        const times = { days: draft.preferredDays, time: draft.preferredTime };
        const wrong = lessonTimesError(times, prog);
        if (wrong) return status(400, { error: wrong });
        // Starting again lets go of the times from an earlier try
        await releaseHolds(db, currentUser.id);
        // Hold the times first and look second, so two families can never both get them
        const held = {
          ...draft,
          assignedTeacherId: teacher.id,
          holdUntil: new Date(Date.now() + HOLD_MS).toISOString(),
        };
        await db.insert(registrations).values(held);
        const others = (await busyTimes(db, { registrationId: id })).get(teacher.id) ?? [];
        const open = openSlots([{ teacher, busy: others }], prog, draft.timezone).get(teacher.id)!;
        const wanted = slotsOf(times);
        if (!wanted?.every((slot) => open.includes(slot))) {
          await db.delete(registrations).where(eq(registrations.id, id));
          return status(409, { error: newBookingError });
        }
      }
      const letGo = async () => {
        if (body.teacherId) await db.delete(registrations).where(eq(registrations.id, id));
      };

      let paymentInit;
      try {
        paymentInit = await paymentService.initializePayment({
          reference,
          amount,
          currency,
          email: body.email.trim().toLowerCase(),
          customerName: body.fullName.trim(),
          successUrl: `${appUrl}/academy/register?reference=${encodeURIComponent(reference)}&checkout=success`,
          cancelUrl: `${appUrl}/academy/register?reference=${encodeURIComponent(reference)}&checkout=cancelled`,
          metadata: {
            shared_soundz_kind: "registration",
            shared_soundz_entity_id: id,
          },
        });
      } catch (err) {
        await letGo();
        if (err instanceof PaymentsUnavailableError) {
          return status(503, { error: err.message });
        }
        if (err instanceof BachsApiError) {
          return status(err.retryable ? 503 : 502, {
            error:
              "We could not start the payment session right now. Please try again shortly.",
          });
        }
        throw err;
      }

      if (!body.teacherId) await db.insert(registrations).values(draft);

      await db.insert(payments).values({
        id: `pay_${crypto.randomUUID().slice(0, 12)}`,
        reference,
        kind: "registration",
        entityId: id,
        provider,
        providerCheckoutId: paymentInit.checkoutId ?? "",
        currency,
        amount,
        status: "pending",
        customerEmail: body.email.trim().toLowerCase(),
        customerName: body.fullName.trim(),
        metadata: JSON.stringify({
          programmeTitle: prog.title,
          instrument: prog.instrument,
          tier: prog.tier,
          checkoutUrl: paymentInit.checkoutUrl,
        }),
        createdAt: now,
      });

      return {
        registrationId: id,
        reference,
        programmeTitle: prog.title,
        currency,
        amount,
        paymentStatus: "pending",
        enrolmentStatus: "awaiting_payment",
        payment: paymentInit,
      };
    })

    // Store Products
    .get("/api/products", async ({ query }) => {
      const rows = await db
        .select()
        .from(products)
        .where(eq(products.active, true))
        .orderBy(desc(products.featured), asc(products.name));

      let list = rows.map(serializeProduct);
      if (query.category && query.category !== "all") {
        list = list.filter((p) => p.category === query.category);
      }
      if (query.search) {
        const q = query.search.toLowerCase();
        list = list.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q),
        );
      }
      return { products: list, categories: PRODUCT_CATEGORIES };
    })

    // Store Checkout Order (unpaid until verified)
    .post("/api/orders", {
      body: t.Object({
        customerName: t.String({ minLength: 2, maxLength: 120 }),
        email: t.String({ format: "email" }),
        phone: t.String({ minLength: 6, maxLength: 40 }),
        address: t.String({ minLength: 4, maxLength: 240 }),
        city: t.String({ minLength: 2, maxLength: 80 }),
        state: t.String({ minLength: 2, maxLength: 80 }),
        country: t.String({ minLength: 2, maxLength: 80 }),
        shippingZone: t.String({ minLength: 2 }),
        currency: t.Union([t.Literal("NGN"), t.Literal("USD")]),
        paymentProvider: t.Optional(t.Literal("bachs")),
        items: t.Array(
          t.Object({
            productId: t.String({ minLength: 1 }),
            quantity: t.Integer({ minimum: 1, maximum: 20 }),
          }),
        ),
      }),
    }, async ({ body, cookie, status }) => {
      if (body.items.length === 0) {
        return status(400, { error: "Your cart is empty." });
      }

      const currency: Currency = body.currency === "USD" ? "USD" : "NGN";
      const provider: PaymentProvider = "bachs";
      const zone = getShippingZone(body.shippingZone);
      const shippingFee = currency === "USD" ? zone.feeUsd : zone.feeNgn;

      const allProducts = await db
        .select()
        .from(products)
        .where(eq(products.active, true));
      const byId = new Map(allProducts.map((p) => [p.id, p]));

      let subtotal = 0;
      const resolvedItems: Array<{
        productId: string;
        name: string;
        quantity: number;
        unitPrice: number;
      }> = [];

      for (const item of body.items) {
        const prod = byId.get(item.productId);
        if (!prod) {
          return status(404, { error: `Product ${item.productId} is no longer available.` });
        }
        if (prod.stock < item.quantity) {
          return status(400, {
            error: `Only ${prod.stock} unit(s) of "${prod.name}" currently in stock.`,
          });
        }
        const unitPrice = currency === "USD" ? prod.priceUsd : prod.priceNgn;
        subtotal += unitPrice * item.quantity;
        resolvedItems.push({
          productId: prod.id,
          name: prod.name,
          quantity: item.quantity,
          unitPrice,
        });
      }

      const total = subtotal + shippingFee;
      const currentUser = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      const id = `ord_${crypto.randomUUID().slice(0, 12)}`;
      const reference = generatePaymentReference("STOR");
      const now = new Date().toISOString();

      let paymentInit;
      try {
        paymentInit = await paymentService.initializePayment({
          reference,
          amount: total,
          currency,
          email: body.email.trim().toLowerCase(),
          customerName: body.customerName.trim(),
          successUrl: `${appUrl}/store/cart?reference=${encodeURIComponent(reference)}&checkout=success`,
          cancelUrl: `${appUrl}/store/cart?reference=${encodeURIComponent(reference)}&checkout=cancelled`,
          metadata: {
            shared_soundz_kind: "order",
            shared_soundz_entity_id: id,
          },
        });
      } catch (err) {
        if (err instanceof PaymentsUnavailableError) {
          return status(503, { error: err.message });
        }
        if (err instanceof BachsApiError) {
          return status(err.retryable ? 503 : 502, {
            error:
              "We could not start the payment session right now. Please try again shortly.",
          });
        }
        throw err;
      }

      await db.insert(orders).values({
        id,
        reference,
        userId: currentUser?.id ?? null,
        customerName: body.customerName.trim(),
        email: body.email.trim().toLowerCase(),
        phone: body.phone.trim(),
        address: body.address.trim(),
        city: body.city.trim(),
        state: body.state.trim(),
        country: body.country.trim(),
        shippingZone: zone.id,
        shippingFee,
        subtotal,
        total,
        currency,
        items: JSON.stringify(resolvedItems),
        paymentStatus: "pending",
        orderStatus: "awaiting_payment",
        createdAt: now,
        updatedAt: now,
      });

      await db.insert(payments).values({
        id: `pay_${crypto.randomUUID().slice(0, 12)}`,
        reference,
        kind: "order",
        entityId: id,
        provider,
        providerCheckoutId: paymentInit.checkoutId ?? "",
        currency,
        amount: total,
        status: "pending",
        customerEmail: body.email.trim().toLowerCase(),
        customerName: body.customerName.trim(),
        metadata: JSON.stringify({
          itemCount: resolvedItems.reduce((acc, i) => acc + i.quantity, 0),
          shippingZone: zone.label,
        }),
        createdAt: now,
      });

      return {
        orderId: id,
        reference,
        currency,
        subtotal,
        shippingFee,
        total,
        paymentStatus: "pending",
        orderStatus: "awaiting_payment",
        payment: paymentInit,
      };
    })

    // Verify Payment (idempotent; ONLY verified payments confirm enrolment/order)
    .post("/api/payments/verify", {
      body: t.Object({
        reference: t.String({ minLength: 4 }),
        sandboxOutcome: t.Optional(t.Union([t.Literal("paid"), t.Literal("failed")])),
      }),
    }, async ({ body, status }) => {
      const payRows = await db
        .select()
        .from(payments)
        .where(eq(payments.reference, body.reference))
        .limit(1);
      const payment = payRows[0];
      if (!payment) {
        return status(404, { error: "Payment reference not found." });
      }

      if (payment.status === "paid") {
        const details = await buildPaymentDetails(payment);
        return {
          ok: true,
          status: "paid",
          reference: payment.reference,
          gatewayReference: payment.gatewayReference,
          kind: payment.kind,
          amount: payment.amount,
          currency: payment.currency,
          alreadyVerified: true,
          details,
        };
      }

      let result;
      try {
        result = await paymentService.verifyPayment({
          reference: payment.reference,
          providerCheckoutId: payment.providerCheckoutId,
          expectedAmount: payment.amount,
          expectedCurrency: payment.currency as Currency,
          sandboxOutcome: body.sandboxOutcome,
        });
      } catch (err) {
        if (err instanceof PaymentsUnavailableError) {
          return status(503, { error: err.message });
        }
        if (err instanceof BachsApiError) {
          return status(err.retryable ? 503 : 502, {
            ok: false,
            status: "pending",
            reference: payment.reference,
            error:
              "We could not reach the payment gateway to confirm this transaction yet. Please try again in a moment.",
          });
        }
        throw err;
      }

      if (result.pending) {
        return status(202, {
          ok: false,
          status: "pending",
          reference: payment.reference,
          error:
            result.reason ??
            "Payment is still being confirmed. Please check again shortly.",
        });
      }

      if (!result.verified) {
        await markPaymentFailed(payment);
        return status(402, {
          ok: false,
          status: "failed",
          reference: payment.reference,
          error:
            result.reason ??
            "Payment could not be verified. Your registration/order remains unpaid.",
        });
      }

      const { alreadyVerified } = await fulfillVerifiedPayment(
        payment,
        result.gatewayReference,
      );
      const details = await buildPaymentDetails(payment);

      return {
        ok: true,
        status: "paid",
        reference: payment.reference,
        gatewayReference: result.gatewayReference,
        kind: payment.kind,
        amount: payment.amount,
        currency: payment.currency,
        alreadyVerified,
        details,
      };
    })

    // Bachs Webhook Reconciliation (HMAC-SHA256 verified, idempotent)
    .post("/api/payments/webhooks/bachs", async ({ request, status }) => {
      const webhookSecret = paymentService.getWebhookSecret();
      if (!webhookSecret) {
        return status(503, { error: "Bachs webhook signing secret is not configured." });
      }

      const rawBody = await request.text();
      const verified = verifyBachsWebhookSignature({
        rawBody,
        secret: webhookSecret,
        signatureHeader: request.headers.get("x-bachs-signature"),
        timestampHeader: request.headers.get("x-bachs-timestamp"),
      });
      if (!verified) {
        return status(401, { error: "Invalid Bachs webhook signature." });
      }

      let payload: unknown;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return status(400, { error: "Invalid JSON webhook payload." });
      }

      const rawEventId =
        payload && typeof payload === "object" && "id" in payload && typeof payload.id === "string"
          ? payload.id
          : null;
      const rawEventType =
        payload &&
        typeof payload === "object" &&
        "type" in payload &&
        typeof payload.type === "string"
          ? payload.type
          : "unknown";

      if (rawEventId) {
        const existingEvent = await db
          .select({ eventId: paymentWebhookEvents.eventId })
          .from(paymentWebhookEvents)
          .where(eq(paymentWebhookEvents.eventId, rawEventId))
          .limit(1);
        if (existingEvent.length > 0) {
          return { status: "duplicate" as const };
        }
      }

      const recordEvent = async (eventId: string, eventType: string, paymentReference = "") => {
        await db
          .insert(paymentWebhookEvents)
          .values({
            eventId,
            provider: "bachs",
            eventType,
            paymentReference,
            createdAt: new Date().toISOString(),
          })
          .onConflictDoNothing();
      };

      const payoutEvent = await payoutService.handleEvent(payload);
      if (payoutEvent) {
        await recordEvent(payoutEvent.eventId, rawEventType, payoutEvent.reference);
        return { status: "processed" as const };
      }

      const collectionSucceeded = parseBachsCollectionSucceededEvent(payload);
      if (collectionSucceeded) {
        const payment = await findPaymentByCheckoutOrReference({
          providerCheckoutId: collectionSucceeded.providerCheckoutId,
          reference: collectionSucceeded.reference,
        });
        if (!payment) {
          await recordEvent(collectionSucceeded.eventId, "collection.succeeded");
          return { status: "ignored" as const };
        }
        const expectedMinor = Math.round(payment.amount * 100);
        if (
          collectionSucceeded.currency !== payment.currency ||
          collectionSucceeded.amountMinor < expectedMinor
        ) {
          return status(422, { error: "Webhook amount or currency mismatch." });
        }

        await fulfillVerifiedPayment(payment, collectionSucceeded.providerChargeId);
        await recordEvent(
          collectionSucceeded.eventId,
          "collection.succeeded",
          payment.reference,
        );
        return { status: "applied" as const };
      }

      const checkoutCompleted = parseBachsCheckoutCompletedEvent(payload);
      if (checkoutCompleted) {
        if (!checkoutCompleted.paymentPaid) {
          await recordEvent(checkoutCompleted.eventId, "checkout.completed");
          return { status: "ignored" as const };
        }
        const payment = await findPaymentByCheckoutOrReference({
          providerCheckoutId: checkoutCompleted.providerCheckoutId,
          reference: checkoutCompleted.reference,
        });
        if (!payment) {
          await recordEvent(checkoutCompleted.eventId, "checkout.completed");
          return { status: "ignored" as const };
        }
        const expectedMinor = Math.round(payment.amount * 100);
        if (
          (checkoutCompleted.currency !== null &&
            checkoutCompleted.currency !== payment.currency) ||
          (checkoutCompleted.amountMinor !== null &&
            checkoutCompleted.amountMinor < expectedMinor)
        ) {
          return status(422, { error: "Webhook amount or currency mismatch." });
        }

        await fulfillVerifiedPayment(
          payment,
          checkoutCompleted.providerChargeId ?? checkoutCompleted.providerCheckoutId,
        );
        await recordEvent(
          checkoutCompleted.eventId,
          "checkout.completed",
          payment.reference,
        );
        return { status: "applied" as const };
      }

      const collectionFailed = parseBachsCollectionFailedEvent(payload);
      if (collectionFailed) {
        const payment = await findPaymentByCheckoutOrReference({
          providerCheckoutId: collectionFailed.providerCheckoutId,
          reference: collectionFailed.reference,
        });
        if (payment) {
          await markPaymentFailed(payment);
        }
        await recordEvent(
          collectionFailed.eventId,
          "collection.failed",
          payment?.reference ?? "",
        );
        return { status: payment ? ("applied" as const) : ("ignored" as const) };
      }

      const refundPaid = parseBachsRefundPaidEvent(payload);
      if (refundPaid) {
        const payRows = await db
          .select()
          .from(payments)
          .where(eq(payments.gatewayReference, refundPaid.providerChargeId))
          .limit(1);
        const payment = payRows[0];
        if (payment && payment.status === "paid") {
          const now = new Date().toISOString();
          await db
            .update(payments)
            .set({ status: "refunded" })
            .where(eq(payments.id, payment.id));
          if (payment.kind === "registration") {
            await db
              .update(registrations)
              .set({ paymentStatus: "refunded", updatedAt: now })
              .where(eq(registrations.id, payment.entityId));
          } else if (payment.kind === "order") {
            await db
              .update(orders)
              .set({ paymentStatus: "refunded", updatedAt: now })
              .where(eq(orders.id, payment.entityId));
          }
          await recordEvent(refundPaid.eventId, "refund.paid", payment.reference);
          return { status: "applied" as const };
        }
        await recordEvent(refundPaid.eventId, "refund.paid");
        return { status: "ignored" as const };
      }

      if (rawEventId) {
        await recordEvent(rawEventId, rawEventType);
      }
      return { status: "ignored" as const };
    })

    // Careers: Teacher Application with CV Upload
    .post("/api/careers/applications", {
      body: t.Object({
        fullName: t.String({ minLength: 2, maxLength: 120 }),
        email: t.String({ format: "email" }),
        phone: t.String({ minLength: 6, maxLength: 40 }),
        country: t.String({ minLength: 2, maxLength: 80 }),
        instrumentSpecialisation: t.String({ minLength: 2, maxLength: 120 }),
        teachingExperience: t.String({ minLength: 2, maxLength: 200 }),
        educationalQualifications: t.String({ minLength: 2, maxLength: 300 }),
        musicCertifications: t.String({ minLength: 2, maxLength: 300 }),
        biography: t.String({ minLength: 20, maxLength: 2500 }),
        portfolioUrl: t.Optional(t.String({ maxLength: 400 })),
        cv: t.File(),
      }),
    }, async ({ body, status }) => {
      if (!body.cv || !(body.cv instanceof File)) {
        return status(400, { error: "Please upload your CV (PDF, DOC, or DOCX)." });
      }

      let uploaded: { relativeUrl: string; filename: string };
      try {
        uploaded = await saveUploadedFile(files, body.cv, "cv");
      } catch (err) {
        return status(400, {
          error: err instanceof Error ? err.message : "Invalid CV file.",
        });
      }

      const id = `app_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();

      await db.insert(teacherApplications).values({
        id,
        fullName: body.fullName.trim(),
        email: body.email.trim().toLowerCase(),
        phone: body.phone.trim(),
        country: body.country.trim(),
        instrumentSpecialisation: body.instrumentSpecialisation.trim(),
        teachingExperience: body.teachingExperience.trim(),
        educationalQualifications: body.educationalQualifications.trim(),
        musicCertifications: body.musicCertifications.trim(),
        biography: body.biography.trim(),
        cvUrl: uploaded.relativeUrl,
        cvFilename: uploaded.filename,
        portfolioUrl: body.portfolioUrl?.trim() ?? "",
        status: "submitted",
        createdAt: now,
        updatedAt: now,
      });

      await sendAndLogEmail(db, {
        recipient: body.email.trim().toLowerCase(),
        subject: "Application Received — Shared Soundz Musical Consult Teaching Team",
        body: `Dear ${body.fullName.trim()},\n\nThank you for applying to join the Shared Soundz Musical Consult teaching team (${body.instrumentSpecialisation.trim()}).\n\nWe have received your application and CV (${uploaded.filename}). Our recruitment team reviews all applications carefully and will contact shortlisted educators to schedule a brief teaching demonstration and interview.\n\nWarm regards,\nShared Soundz Musical Consult`,
        kind: "teacher_application_ack",
      });

      await sendAndLogEmail(db, {
        recipient: getAdminNotificationEmail(),
        subject: `New Educator Application: ${body.fullName.trim()} (${body.instrumentSpecialisation.trim()})`,
        body: `A new music educator has applied.\n\nApplicant: ${body.fullName.trim()} (${body.email.trim()})\nCountry: ${body.country.trim()}\nSpecialisation: ${body.instrumentSpecialisation.trim()}\nCV: ${uploaded.filename}\n\nReview and download CV in the Administrator Dashboard.`,
        kind: "admin_new_application",
      });

      return {
        ok: true,
        applicationId: id,
        message:
          "Application submitted! An acknowledgement email has been sent to your inbox.",
      };
    })

    // Contact Enquiry (with honeypot spam check)
    .post("/api/enquiries", {
      body: t.Object({
        fullName: t.String({ minLength: 2, maxLength: 120 }),
        email: t.String({ format: "email" }),
        phone: t.Optional(t.String({ maxLength: 40 })),
        subject: t.String({ minLength: 2, maxLength: 160 }),
        message: t.String({ minLength: 10, maxLength: 3000 }),
        website: t.Optional(t.String()),
      }),
    }, async ({ body }) => {
      if (body.website && body.website.trim().length > 0) {
        // Honeypot triggered — silently accept to deter bots
        return { ok: true, id: "ignored" };
      }
      const id = `enq_${crypto.randomUUID().slice(0, 12)}`;
      const now = new Date().toISOString();

      await db.insert(enquiries).values({
        id,
        fullName: body.fullName.trim(),
        email: body.email.trim().toLowerCase(),
        phone: body.phone?.trim() ?? "",
        subject: body.subject.trim(),
        message: body.message.trim(),
        status: "new",
        createdAt: now,
      });

      await sendAndLogEmail(db, {
        recipient: getAdminNotificationEmail(),
        subject: `New Website Enquiry: ${body.subject.trim()}`,
        body: `From: ${body.fullName.trim()} (${body.email.trim()}, ${body.phone?.trim() || "No phone"})\n\n${body.message.trim()}`,
        kind: "admin_new_enquiry",
      });

      return { ok: true, id };
    })

    // Grounded AI Assistant
    .post("/api/assistant/chat", {
      body: t.Object({
        message: t.String({ minLength: 1, maxLength: 800 }),
      }),
    }, async ({ body }) => {
      const [settings, progRows, prodRows, faqRows] = await Promise.all([
        getSettingsMap(db),
        db.select().from(programmes).where(eq(programmes.active, true)),
        db.select().from(products).where(eq(products.active, true)),
        db.select().from(faqs).where(eq(faqs.active, true)),
      ]);

      const reply = answerFromKnowledgeBase(body.message, {
        programmes: progRows.map((p) => ({
          instrument: p.instrument,
          tier: p.tier,
          title: p.title,
          overview: p.overview,
          duration: p.duration,
          lessonFrequency: p.lessonFrequency,
          classFormat: p.classFormat,
          feeNgn: p.feeNgn,
          feeUsd: p.feeUsd,
        })),
        products: prodRows.map((p) => ({
          name: p.name,
          category: p.category,
          priceNgn: p.priceNgn,
          priceUsd: p.priceUsd,
          stock: p.stock,
        })),
        faqs: faqRows.map((f) => ({
          question: f.question,
          answer: f.answer,
          category: f.category,
        })),
        settings: {
          businessEmail: settings.businessEmail ?? "hello@sharedsoundz.com",
          whatsappNumber: settings.whatsappNumber ?? "+2348012345678",
          location: settings.location ?? "Lagos, Nigeria & Global Diaspora",
          shippingPolicy: settings.shippingPolicy ?? "",
          paymentInfo: settings.paymentInfo ?? "",
          careersSummary: settings.careersSummary ?? "",
        },
      });

      return reply;
    })

    // Customer / Student Account Overview (with enrolment timetable, class timeline & Meet links)
    .get("/api/account/overview", async ({ cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in to view your account." });

      const [myRegs, myOrders, allProgs, allTeachers, allReviews] = await Promise.all([
        db
          .select()
          .from(registrations)
          .where(
            user.emailVerified
              ? or(eq(registrations.userId, user.id), eq(registrations.email, user.email))
              : eq(registrations.userId, user.id),
          )
          .orderBy(desc(registrations.createdAt)),
        db
          .select()
          .from(orders)
          .where(
            user.emailVerified
              ? or(eq(orders.userId, user.id), eq(orders.email, user.email))
              : eq(orders.userId, user.id),
          )
          .orderBy(desc(orders.createdAt)),
        db.select().from(programmes),
        db.select().from(teachers),
        db.select().from(teacherReviews),
      ]);
      const reviewByReg = new Map(allReviews.map((v) => [v.registrationId, v]));

      const progById = new Map(allProgs.map((p) => [p.id, p]));
      const teacherById = new Map(allTeachers.map((tr) => [tr.id, tr]));

      const enrichedRegs = await Promise.all(
        myRegs.map(async (reg) => {
          const prog = progById.get(reg.programmeId);
          const teacher = reg.assignedTeacherId
            ? teacherById.get(reg.assignedTeacherId)
            : undefined;
          const sessionList = await ensureSessionsForRegistration(db, reg, prog);
          const first = sessionList[0];
          const termEnd = sessionList.map((l) => l.scheduledEnd).sort().at(-1);

          const { adminNotes: _adminNotes, platformPercent: _percent, ...studentReg } = reg;
          const review = reviewByReg.get(reg.id);
          return {
            ...studentReg,
            review: review ? { rating: review.rating, comment: review.comment } : null,
            programmeTitle: prog?.title ?? `Online ${reg.instrument} — ${reg.tier}`,
            programmeDuration: prog?.duration ?? "12 Weeks (1 Term)",
            lessonFrequency: prog?.lessonFrequency ?? "2 sessions per week (45 mins each)",
            classFormat: prog?.classFormat ?? "Live 1-on-1 online video lessons (Google Meet)",
            assignedTeacher: teacher
              ? {
                  fullName: teacher.fullName,
                  qualifications: teacher.qualifications,
                  country: teacher.country,
                  photoUrl: teacher.photoUrl,
                }
              : null,
            termStart: first?.scheduledStart ?? reg.createdAt,
            termEnd: termEnd ?? reg.createdAt,
            allottedMinutes: first?.allottedMinutes ?? programmeSchedule(prog).allottedMinutes,
            sessions: sessionList,
          };
        }),
      );

      return {
        user,
        registrations: enrichedRegs,
        orders: myOrders.map((o) => ({
          ...o,
          items: JSON.parse(o.items),
        })),
      };
    })

    // Student pays for an enrolment left unpaid
    .post("/api/account/registrations/:id/pay", async ({ params, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });
      const found = await findEnrolment(params.id);
      if (!found || !ownsRecord(user, found.reg)) {
        return status(404, { error: "Enrolment not found." });
      }
      const { reg, prog } = found;
      if (reg.paymentStatus === "paid") return { status: "paid" as const, reference: reg.reference };
      if (reg.enrolmentStatus !== "awaiting_payment" || reg.paymentStatus === "refunded") {
        return status(409, { error: "This enrolment can no longer be paid for. Please contact us." });
      }
      if (!prog?.active) {
        return status(409, { error: "This course is no longer available. Please contact us." });
      }

      const attempts = await db
        .select()
        .from(payments)
        .where(and(eq(payments.kind, "registration"), eq(payments.entityId, reg.id)))
        .orderBy(asc(payments.createdAt));
      const last = attempts.at(-1);

      try {
        // Ask about earlier checkouts first, so nobody pays twice
        for (const attempt of [...attempts].reverse()) {
          if (!attempt.providerCheckoutId) continue;
          const earlier = await paymentService.verifyPayment({
            reference: attempt.reference,
            providerCheckoutId: attempt.providerCheckoutId,
            expectedAmount: attempt.amount,
            expectedCurrency: attempt.currency as Currency,
          });
          if (earlier.verified) {
            await fulfillVerifiedPayment(attempt, earlier.gatewayReference);
            return { status: "paid" as const, reference: attempt.reference };
          }
          const { checkoutUrl } = JSON.parse(attempt.metadata) as { checkoutUrl?: string | null };
          if (earlier.pending && !checkoutUrl) {
            return status(503, {
              error: "An earlier payment page is still open. Please try again in an hour.",
            });
          }
          if (earlier.pending && checkoutUrl) {
            return { status: "pending" as const, reference: attempt.reference, checkoutUrl };
          }
        }

        if (reg.assignedTeacherId && reg.scheduleStatus === "requested") {
          await db
            .update(registrations)
            .set({ holdUntil: new Date(Date.now() + HOLD_MS).toISOString() })
            .where(eq(registrations.id, reg.id));
          if (await findTeacherClash(db, reg, prog, reg.assignedTeacherId)) {
            await db.update(registrations).set({ holdUntil: "" }).where(eq(registrations.id, reg.id));
            return status(409, {
              error: "Those times have been taken since you booked. Please book again with new times.",
            });
          }
        }

        // Two clicks at once share this reference, so they open the same checkout
        const reference = `${reg.reference}-${attempts.length + 1}`;
        const init = await paymentService.initializePayment({
          reference,
          amount: reg.amount,
          currency: reg.currency as Currency,
          email: reg.email,
          customerName: reg.fullName,
          successUrl: `${appUrl}/academy/register?reference=${encodeURIComponent(reference)}&checkout=success`,
          cancelUrl: `${appUrl}/account`,
          metadata: {
            shared_soundz_kind: "registration",
            shared_soundz_entity_id: reg.id,
          },
        });
        const now = new Date().toISOString();
        await db
          .insert(payments)
          .values({
            id: `pay_${crypto.randomUUID().slice(0, 12)}`,
            reference,
            kind: "registration",
            entityId: reg.id,
            provider: "bachs",
            providerCheckoutId: init.checkoutId ?? "",
            currency: reg.currency,
            amount: reg.amount,
            status: "pending",
            customerEmail: reg.email,
            customerName: reg.fullName,
            metadata: JSON.stringify({
              programmeTitle: prog.title,
              instrument: prog.instrument,
              tier: prog.tier,
              checkoutUrl: init.checkoutUrl,
            }),
            createdAt: now,
          })
          .onConflictDoNothing();
        if (last) await markPaymentFailed(last);
        await db
          .update(registrations)
          .set({ paymentStatus: "pending", updatedAt: now })
          .where(and(eq(registrations.id, reg.id), ne(registrations.paymentStatus, "paid")));
        return { status: "pending" as const, reference, checkoutUrl: init.checkoutUrl };
      } catch (err) {
        if (err instanceof PaymentsUnavailableError) return status(503, { error: err.message });
        if (err instanceof BachsApiError) {
          return status(err.retryable ? 503 : 502, {
            error: "We could not open the payment page right now. Please try again shortly.",
          });
        }
        throw err;
      }
    })

    // Student accepts suggested lesson times, or asks for different ones
    .post("/api/account/registrations/:id/lesson-times", {
      body: t.Object({
        action: t.Union([t.Literal("accept"), t.Literal("request")]),
        days: t.String({ maxLength: 120 }),
        time: t.String({ maxLength: 120 }),
      }),
    }, async ({ params, body, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });
      const found = await findEnrolment(params.id);
      if (!found || !ownsRecord(user, found.reg)) {
        return status(404, { error: "Enrolment not found." });
      }
      const { reg, prog } = found;
      if (reg.paymentStatus !== "paid" || reg.enrolmentStatus === "cancelled") {
        return status(409, { error: "Lesson times are agreed once the enrolment is paid." });
      }
      if (reg.scheduleStatus === "approved") {
        return status(409, { error: "Your lesson times are already confirmed." });
      }
      const times = { days: body.days.trim(), time: body.time.trim() };
      const notifyAdmin = (subject: string, line: string) =>
        sendAndLogEmail(db, {
          recipient: getAdminNotificationEmail(),
          subject: `${subject}: ${reg.fullName} (${reg.reference})`,
          body: `${line}\n\nTimes: ${times.days} at ${times.time} (${reg.timezone})\n\n${appUrl}/admin`,
          kind: "admin_lesson_times_reply",
        });

      if (body.action === "accept") {
        const [teacher] = await db
          .select()
          .from(teachers)
          .where(eq(teachers.id, reg.assignedTeacherId ?? ""))
          .limit(1);
        if (
          reg.scheduleStatus !== "proposed" ||
          !teacher?.active ||
          !sameTimes(times, { days: reg.proposedDays, time: reg.proposedTime })
        ) {
          return status(409, { error: "This suggestion has changed. Reload the page to see it." });
        }
        const result = await approveLessonTimes(reg, prog, teacher, times);
        if ("error" in result) {
          return status(409, {
            error: "Those times have just been taken. Please choose other times.",
          });
        }
        await notifyAdmin("Lesson times accepted", "The student accepted your suggested times.");
        return { ok: true, scheduleStatus: "approved" };
      }

      const error = lessonTimesError(times, prog);
      if (error) return status(400, { error });
      const updated = await db
        .update(registrations)
        .set({
          preferredDays: times.days,
          preferredTime: times.time,
          proposedDays: "",
          proposedTime: "",
          scheduleNote: "",
          scheduleStatus: "requested",
          updatedAt: new Date().toISOString(),
        })
        .where(and(eq(registrations.id, reg.id), ne(registrations.scheduleStatus, "approved")))
        .returning({ id: registrations.id });
      if (updated.length === 0) {
        return status(409, { error: "Your lesson times are already confirmed." });
      }
      await notifyAdmin("New lesson times requested", "The student asked for different times.");
      return { ok: true, scheduleStatus: "requested" };
    })

    // Student rates the teacher, or changes an earlier rating
    .put("/api/account/registrations/:id/review", {
      body: t.Object({
        rating: t.Integer({ minimum: 1, maximum: 5 }),
        comment: t.String({ maxLength: 600 }),
      }),
    }, async ({ params, body, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });
      const found = await findEnrolment(params.id);
      if (!found || !ownsRecord(user, found.reg)) {
        return status(404, { error: "Enrolment not found." });
      }
      const teacherId = found.reg.assignedTeacherId;
      const [taught] = await db
        .select({ id: lessonSessions.id })
        .from(lessonSessions)
        .where(
          and(
            eq(lessonSessions.registrationId, found.reg.id),
            eq(lessonSessions.studentMarkedDone, true),
          ),
        )
        .limit(1);
      if (!teacherId || !taught) {
        return status(409, { error: "You can rate your teacher after your first lesson." });
      }
      const review = { teacherId, rating: body.rating, comment: body.comment.trim() };
      await db
        .insert(teacherReviews)
        .values({ registrationId: found.reg.id, ...review, createdAt: new Date().toISOString() })
        .onConflictDoUpdate({ target: teacherReviews.registrationId, set: review });
      return { ok: true };
    })

    // Student asks to move one lesson, or withdraws that request with an empty start
    .post("/api/account/sessions/:id/move-request", {
      body: t.Object({
        start: t.String({ maxLength: 40 }),
        note: t.Optional(t.String({ maxLength: 500 })),
      }),
    }, async ({ params, body, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });
      const found = await findLesson(db, params.id);
      if (!found || !ownsRecord(user, found.reg)) {
        return status(404, { error: "Lesson not found." });
      }
      const { lesson, reg } = found;
      const now = new Date().toISOString();
      const note = (body.note ?? "").trim();
      if (body.start === "") {
        await db
          .update(lessonSessions)
          .set({ requestedStart: "", moveNote: "", updatedAt: now })
          .where(eq(lessonSessions.id, lesson.id));
        return { ok: true, requestedStart: "" };
      }
      if (
        reg.enrolmentStatus === "cancelled" ||
        lesson.studentMarkedDone ||
        lesson.scheduledStart <= now
      ) {
        return status(409, {
          error: "This lesson has already started. Contact us if you need to change it.",
        });
      }
      const start = parseNewStart(body.start);
      if (!start) return status(400, { error: "Choose a day and time that is still to come." });
      if (start === lesson.scheduledStart) {
        return status(400, { error: "That is when the lesson already is." });
      }
      const overlap = await findOverlap(db, lesson, reg, start);
      if (overlap) {
        return status(409, {
          error: overlap.sameStudent
            ? "You already have a lesson then. Choose another time."
            : "Your teacher is busy then. Choose another time.",
        });
      }
      await db
        .update(lessonSessions)
        .set({ requestedStart: start, moveNote: note, updatedAt: now })
        .where(eq(lessonSessions.id, lesson.id));
      await sendAndLogEmail(db, {
        recipient: getAdminNotificationEmail(),
        subject: `Lesson move requested: ${reg.fullName} (${reg.reference})`,
        body: `${reg.fullName} asks to move lesson ${lesson.sessionNumber}.\n\nFrom: ${formatLessonTime(lesson.scheduledStart, "Africa/Lagos")}\nTo: ${formatLessonTime(start, "Africa/Lagos")}\n${note ? `Message: ${note}\n` : ""}\nApprove or decline it at ${appUrl}/admin under Online Academy, Enrolments.`,
        kind: "admin_lesson_move_request",
      });
      return { ok: true, requestedStart: start };
    })

    // Student ticks or unticks a class session as completed on their timeline
    .patch("/api/account/sessions/:id/toggle", {
      body: t.Object({
        completed: t.Boolean(),
      }),
    }, async ({ params, body, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });

      const rows = await db
        .select()
        .from(lessonSessions)
        .where(eq(lessonSessions.id, params.id))
        .limit(1);
      const session = rows[0];
      if (!session) return status(404, { error: "Class session not found." });

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.id, session.registrationId))
        .limit(1);
      const reg = regRows[0];
      if (!reg || (!ownsRecord(user, reg) && user.role !== "admin")) {
        return status(403, { error: "You can only update your own lesson timeline." });
      }

      const now = new Date().toISOString();
      const done = body.completed;
      if (done && session.scheduledStart > now) {
        return status(409, { error: "You can mark a lesson as done once it has started." });
      }
      if (!done && (await isWithdrawn(db, session))) {
        return status(409, { error: "Your teacher has already been paid for this lesson. Contact us if this is wrong." });
      }
      await db
        .update(lessonSessions)
        .set({
          studentMarkedDone: done,
          studentMarkedAt: done ? now : null,
          ...(done ? { requestedStart: "", moveNote: "" } : {}),
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, session.id));

      return {
        ok: true,
        id: session.id,
        studentMarkedDone: done,
        studentMarkedAt: done ? now : null,
      };
    })

    // Track student joining Google Meet for a class session
    .post("/api/account/sessions/:id/join", async ({ params, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });

      const rows = await db
        .select()
        .from(lessonSessions)
        .where(eq(lessonSessions.id, params.id))
        .limit(1);
      const session = rows[0];
      if (!session) return status(404, { error: "Class session not found." });

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.id, session.registrationId))
        .limit(1);
      const reg = regRows[0];
      if (!reg || (!ownsRecord(user, reg) && user.role !== "admin")) {
        return status(403, { error: "Access denied for this lesson room." });
      }
      if (!session.meetUrl) {
        return status(409, { error: "Your lesson link has not been added yet." });
      }

      const now = new Date().toISOString();
      const nextStatus =
        session.meetVerificationStatus === "verified" ? "verified" : "in_progress";
      const joinedAt = session.meetJoinedAt ?? now;

      await db
        .update(lessonSessions)
        .set({
          meetJoinedAt: joinedAt,
          meetVerificationStatus: nextStatus,
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, session.id));

      return {
        ok: true,
        meetUrl: session.meetUrl,
        meetJoinedAt: joinedAt,
        meetVerificationStatus: nextStatus,
      };
    })

    // Sync Google Meet duration record (live Workspace API or tracked telemetry)
    .post("/api/account/sessions/:id/sync-meet", async ({ params, cookie, status }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      if (!user) return status(401, { error: "Please sign in first." });

      const rows = await db
        .select()
        .from(lessonSessions)
        .where(eq(lessonSessions.id, params.id))
        .limit(1);
      const session = rows[0];
      if (!session) return status(404, { error: "Class session not found." });

      const regRows = await db
        .select()
        .from(registrations)
        .where(eq(registrations.id, session.registrationId))
        .limit(1);
      const reg = regRows[0];
      if (!reg || (!ownsRecord(user, reg) && user.role !== "admin")) {
        return status(403, { error: "Access denied for this lesson session." });
      }

      const synced = await syncGoogleMeetSessionDuration(session);
      const now = new Date().toISOString();

      await db
        .update(lessonSessions)
        .set({
          meetVerifiedMinutes: synced.meetVerifiedMinutes,
          meetVerificationStatus: synced.meetVerificationStatus,
          updatedAt: now,
        })
        .where(eq(lessonSessions.id, session.id));

      return {
        ok: true,
        ...synced,
      };
    })

    .use(teacherRoutes({ db, files, appUrl, payoutService, resolveUser }))

    // -------------------------------------------------------------------------
    // ADMINISTRATOR DASHBOARD API (Strict Admin Role Guard)
    // -------------------------------------------------------------------------
    .group("/api/admin", (admin) =>
      admin
        .derive(async ({ cookie }) => {
          const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
          return { adminUser: user?.role === "admin" ? user : null };
        })
        .onBeforeHandle(({ adminUser, status }) => {
          if (!adminUser) {
            return status(403, { error: "Administrator access required." });
          }
        })

        // Dashboard Overview
        .get("/overview", async () => {
          const [
            allRegs,
            allOrders,
            allPayments,
            allApps,
            allEnquiries,
            allProducts,
            allTeachers,
            allEmails,
            moveRequests,
            statements,
          ] = await Promise.all([
            db.select().from(registrations).orderBy(desc(registrations.createdAt)),
            db.select().from(orders).orderBy(desc(orders.createdAt)),
            db.select().from(payments).orderBy(desc(payments.createdAt)),
            db
              .select()
              .from(teacherApplications)
              .orderBy(desc(teacherApplications.createdAt)),
            db.select().from(enquiries).orderBy(desc(enquiries.createdAt)),
            db.select().from(products),
            db.select().from(teachers),
            db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(25),
            openMoveRequests(),
            teacherStatements(db),
          ]);

          const paidPayments = allPayments.filter((p) => p.status === "paid");
          const revenueNgn = paidPayments
            .filter((p) => p.currency === "NGN")
            .reduce((s, p) => s + p.amount, 0);
          const revenueUsd = paidPayments
            .filter((p) => p.currency === "USD")
            .reduce((s, p) => s + p.amount, 0);

          return {
            metrics: {
              totalRegistrations: allRegs.length,
              confirmedEnrolments: allRegs.filter((r) => r.paymentStatus === "paid").length,
              unpaidRegistrations: allRegs.filter((r) => r.paymentStatus !== "paid").length,
              lessonMovesToApprove: moveRequests.length,
              lessonTimesToApprove: allRegs.filter(
                (r) =>
                  r.paymentStatus === "paid" &&
                  r.scheduleStatus === "requested" &&
                  r.enrolmentStatus !== "cancelled",
              ).length,
              totalOrders: allOrders.length,
              paidOrders: allOrders.filter((o) => o.paymentStatus === "paid").length,
              lowStockProducts: allProducts.filter((p) => p.stock <= 3).length,
              pendingApplications: allApps.filter((a) => a.status === "submitted").length,
              approvedTeachers: allTeachers.filter((tr) => tr.active && tr.reviewStatus === "approved").length,
              teachersToApprove: allTeachers.filter((tr) => tr.reviewStatus === "submitted").length,
              withdrawalsToPay: statements.filter((s) => s.status === "requested").length,
              unreadEnquiries: allEnquiries.filter((e) => e.status === "new").length,
              revenueNgn,
              revenueUsd,
            },
            recentRegistrations: allRegs.slice(0, 6),
            recentOrders: allOrders.slice(0, 6),
            recentApplications: allApps.slice(0, 6),
            recentEmails: allEmails,
          };
        })

        // Academy Management
        .get("/programmes", async () => {
          const [rows, regRows] = await Promise.all([
            db.select().from(programmes).orderBy(asc(programmes.sortOrder)),
            db.select({ programmeId: registrations.programmeId }).from(registrations),
          ]);
          const countMap = new Map<string, number>();
          for (const r of regRows) {
            countMap.set(r.programmeId, (countMap.get(r.programmeId) ?? 0) + 1);
          }
          return {
            programmes: rows.map((row) => ({
              ...serializeProgramme(row),
              enrolledCount: countMap.get(row.id) ?? 0,
            })),
          };
        })
        .post("/programmes", {
          body: t.Object({
            instrument: t.String({ minLength: 2, maxLength: 40 }),
            tier: t.String({ minLength: 2, maxLength: 40 }),
            title: t.String({ minLength: 2, maxLength: 140 }),
            overview: t.String({ minLength: 10, maxLength: 2000 }),
            learningObjectives: t.Array(t.String()),
            duration: t.String({ minLength: 2, maxLength: 80 }),
            lessonFrequency: t.String({ minLength: 2, maxLength: 120 }),
            classFormat: t.String({ minLength: 2, maxLength: 160 }),
            benefits: t.Array(t.String()),
            requirements: t.Array(t.String()),
            feeNgn: t.Integer({ minimum: 0 }),
            feeUsd: t.Integer({ minimum: 0 }),
            active: t.Boolean(),
          }),
        }, async ({ body }) => {
          const now = new Date().toISOString();
          const existing = await db.select({ sortOrder: programmes.sortOrder }).from(programmes);
          const maxOrder = existing.reduce((m, r) => Math.max(m, r.sortOrder), 0);
          const id = `prog_${crypto.randomUUID().slice(0, 10)}`;
          const slug = `${slugify(body.title)}-${id.slice(-4)}`;

          await db.insert(programmes).values({
            id,
            slug,
            instrument: body.instrument.trim().toLowerCase(),
            tier: body.tier.trim().toLowerCase(),
            title: body.title.trim(),
            overview: body.overview.trim(),
            learningObjectives: JSON.stringify(body.learningObjectives),
            duration: body.duration.trim(),
            lessonFrequency: body.lessonFrequency.trim(),
            classFormat: body.classFormat.trim(),
            benefits: JSON.stringify(body.benefits),
            requirements: JSON.stringify(body.requirements),
            feeNgn: body.feeNgn,
            feeUsd: body.feeUsd,
            active: body.active,
            sortOrder: maxOrder + 1,
            updatedAt: now,
          });

          const [created] = await db
            .select()
            .from(programmes)
            .where(eq(programmes.id, id));
          return {
            programme: created ? { ...serializeProgramme(created), enrolledCount: 0 } : null,
          };
        })
        .put("/programmes/:id", {
          body: t.Object({
            instrument: t.Optional(t.String({ minLength: 2, maxLength: 40 })),
            tier: t.Optional(t.String({ minLength: 2, maxLength: 40 })),
            title: t.String({ minLength: 2 }),
            overview: t.String({ minLength: 10 }),
            learningObjectives: t.Array(t.String()),
            duration: t.String({ minLength: 2 }),
            lessonFrequency: t.String({ minLength: 2 }),
            classFormat: t.String({ minLength: 2 }),
            benefits: t.Array(t.String()),
            requirements: t.Array(t.String()),
            feeNgn: t.Integer({ minimum: 0 }),
            feeUsd: t.Integer({ minimum: 0 }),
            active: t.Boolean(),
          }),
        }, async ({ params, body, status }) => {
          const now = new Date().toISOString();
          const existing = await db
            .select({ id: programmes.id })
            .from(programmes)
            .where(eq(programmes.id, params.id))
            .limit(1);
          if (existing.length === 0) return status(404, { error: "Programme not found." });

          await db
            .update(programmes)
            .set({
              ...(body.instrument ? { instrument: body.instrument.trim().toLowerCase() } : {}),
              ...(body.tier ? { tier: body.tier.trim().toLowerCase() } : {}),
              title: body.title.trim(),
              overview: body.overview.trim(),
              learningObjectives: JSON.stringify(body.learningObjectives),
              duration: body.duration.trim(),
              lessonFrequency: body.lessonFrequency.trim(),
              classFormat: body.classFormat.trim(),
              benefits: JSON.stringify(body.benefits),
              requirements: JSON.stringify(body.requirements),
              feeNgn: body.feeNgn,
              feeUsd: body.feeUsd,
              active: body.active,
              updatedAt: now,
            })
            .where(eq(programmes.id, params.id));

          const [updated] = await db
            .select()
            .from(programmes)
            .where(eq(programmes.id, params.id));
          return { programme: updated ? serializeProgramme(updated) : null };
        })
        .delete("/programmes/:id", async ({ params, status }) => {
          const existing = await db
            .select({ id: programmes.id })
            .from(programmes)
            .where(eq(programmes.id, params.id))
            .limit(1);
          if (existing.length === 0) return status(404, { error: "Course not found." });

          const enrolled = await db
            .select({ id: registrations.id })
            .from(registrations)
            .where(eq(registrations.programmeId, params.id));

          if (enrolled.length > 0) {
            return status(409, {
              error: `Cannot delete: ${enrolled.length} student ${enrolled.length === 1 ? "enrolment" : "enrolments"} are linked to this course. Archive it instead to hide it from new registrations while preserving student timetables and payment records.`,
            });
          }

          await db.delete(programmes).where(eq(programmes.id, params.id));
          return { ok: true };
        })
        .get("/registrations", async () => {
          const rows = await db
            .select()
            .from(registrations)
            .orderBy(desc(registrations.createdAt));
          const linked = await db
            .select({
              registrationId: lessonSessions.registrationId,
              meetUrl: lessonSessions.meetUrl,
            })
            .from(lessonSessions)
            .where(
              and(
                ne(lessonSessions.meetUrl, ""),
                gt(lessonSessions.scheduledEnd, new Date().toISOString()),
              ),
            )
            .orderBy(asc(lessonSessions.sessionNumber));
          const asked = await openMoveRequests();
          // Only lessons still to come, the ones that saving a link changes
          const linkByReg = new Map(linked.map((l) => [l.registrationId, l.meetUrl]));
          return {
            registrations: rows.map((r) => ({
              ...r,
              lessonLink: linkByReg.get(r.id) ?? "",
              moveRequests: asked.filter((l) => l.registrationId === r.id).length,
            })),
          };
        })
        .put("/registrations/:id/lesson-link", { body: t.Object({ url: t.String({ maxLength: 500 }) }) }, async ({ params, body, status }) => {
          const url = body.url.trim();
          if (url && !(URL.canParse(url) && new URL(url).protocol === "https:")) {
            return status(400, { error: "Enter a full link starting with https://" });
          }
          const [reg] = await db
            .select()
            .from(registrations)
            .where(eq(registrations.id, params.id))
            .limit(1);
          if (!reg) return status(404, { error: "Enrolment not found." });
          const [prog] = await db
            .select()
            .from(programmes)
            .where(eq(programmes.id, reg.programmeId))
            .limit(1);
          const scheduled = await ensureSessionsForRegistration(db, reg, prog);
          if (scheduled.length === 0) {
            return status(409, {
              error: "Approve the lesson times first, then add the link.",
            });
          }
          const now = new Date().toISOString();
          const updated = await db
            .update(lessonSessions)
            .set({
              meetUrl: url,
              meetSpaceName: "",
              meetProviderMode: url ? "manual" : "unassigned",
              updatedAt: now,
            })
            .where(
              and(eq(lessonSessions.registrationId, reg.id), gt(lessonSessions.scheduledEnd, now)),
            )
            .returning({ id: lessonSessions.id });
          if (updated.length === 0) {
            return status(409, { error: "This term has no upcoming lessons." });
          }
          return { ok: true, updatedLessons: updated.length };
        })
        .get("/registrations/:id/lessons", async ({ params }) => ({
          lessons: await db
            .select()
            .from(lessonSessions)
            .where(eq(lessonSessions.registrationId, params.id))
            .orderBy(asc(lessonSessions.scheduledStart)),
        }))
        // Move one lesson, or decline the student's request to move it
        .post("/sessions/:id/move", {
          body: t.Object({
            action: t.Union([t.Literal("move"), t.Literal("accept"), t.Literal("decline")]),
            start: t.String({ minLength: 1, maxLength: 40 }),
            note: t.Optional(t.String({ maxLength: 500 })),
          }),
        }, async ({ params, body, status }) => {
          const found = await findLesson(db, params.id);
          if (!found) return status(404, { error: "Lesson not found." });
          const { lesson, reg, teacher } = found;
          const note = (body.note ?? "").trim();
          const signOff = `${note ? `\n${note}\n` : ""}\nSee your timetable at ${appUrl}/account.\n\nShared Soundz Musical Consult`;

          if (body.action !== "move" && body.start !== lesson.requestedStart) {
            return status(409, {
              error: "The student has changed this request. Reload the page to see it.",
            });
          }
          if (body.action === "decline") {
            await db
              .update(lessonSessions)
              .set({ requestedStart: "", moveNote: "", updatedAt: new Date().toISOString() })
              .where(eq(lessonSessions.id, lesson.id));
            const email = await sendAndLogEmail(db, {
              recipient: reg.email,
              subject: `We could not move lesson ${lesson.sessionNumber} (${reg.reference})`,
              body: `Hello ${reg.fullName},\n\nWe could not move lesson ${lesson.sessionNumber}. It is still on ${formatLessonTime(lesson.scheduledStart, reg.timezone)}.\n${signOff}`,
              kind: "lesson_move_declined",
            });
            return { ok: true, emailed: email.status === "sent" };
          }

          if (reg.enrolmentStatus === "cancelled" || lesson.studentMarkedDone) {
            return status(409, { error: "This lesson is finished or cancelled." });
          }
          const start = parseNewStart(body.start);
          if (!start) return status(400, { error: "Choose a day and time that is still to come." });
          if (start === lesson.scheduledStart) {
            return status(400, { error: "That is when the lesson already is." });
          }
          const overlap = await findOverlap(db, lesson, reg, start);
          if (overlap) {
            return status(409, {
              error: overlap.sameStudent
                ? `${reg.fullName} already has a lesson then.`
                : `${teacher?.fullName ?? "The teacher"} already teaches ${overlap.studentName} then.`,
            });
          }
          if (!(await moveLesson(db, lesson, start))) {
            return status(409, { error: "This lesson has just changed. Reload the page." });
          }
          const email = await sendAndLogEmail(db, {
            recipient: reg.email,
            subject: `Lesson ${lesson.sessionNumber} has moved (${reg.reference})`,
            body: `Hello ${reg.fullName},\n\nLesson ${lesson.sessionNumber} has moved.\n\nOld time: ${formatLessonTime(lesson.scheduledStart, reg.timezone)}\nNew time: ${formatLessonTime(start, reg.timezone)}\n${signOff}`,
            kind: "lesson_moved",
          });
          await tellTeacher(db, lesson.teacherId, {
            appUrl,
            subject: `Lesson moved: ${reg.fullName}`,
            message: `Lesson ${lesson.sessionNumber} with ${reg.fullName} has moved to ${formatLessonTime(start, teacher?.timezone ?? "Africa/Lagos")}.`,
          });
          return { ok: true, emailed: email.status === "sent" };
        })
        // Approve the student's lesson times with a teacher, or suggest others
        .post("/registrations/:id/lesson-times", {
          body: t.Object({
            action: t.Union([t.Literal("approve"), t.Literal("propose")]),
            teacherId: t.String({ maxLength: 80 }),
            days: t.String({ maxLength: 120 }),
            time: t.String({ maxLength: 120 }),
            note: t.Optional(t.String({ maxLength: 500 })),
          }),
        }, async ({ params, body, status }) => {
          const found = await findEnrolment(params.id);
          if (!found) return status(404, { error: "Enrolment not found." });
          const { reg, prog } = found;
          if (reg.paymentStatus !== "paid" || reg.enrolmentStatus === "cancelled") {
            return status(409, { error: "Lesson times are agreed once the enrolment is paid." });
          }
          if (reg.scheduleStatus === "approved") {
            return status(409, { error: "These lesson times are already approved." });
          }
          const [teacher] = await db
            .select()
            .from(teachers)
            .where(eq(teachers.id, body.teacherId))
            .limit(1);
          if (!teacher?.active) return status(400, { error: "Choose a teacher for these lessons." });
          const times = { days: body.days.trim(), time: body.time.trim() };

          if (body.action === "approve") {
            const agreeable =
              sameTimes(times, { days: reg.preferredDays, time: reg.preferredTime }) ||
              (reg.scheduleStatus === "proposed" &&
                sameTimes(times, { days: reg.proposedDays, time: reg.proposedTime }));
            if (!agreeable) {
              return status(409, {
                error: "The student has changed their times. Reload the page to see them.",
              });
            }
            const result = await approveLessonTimes(reg, prog, teacher, times);
            if ("error" in result) return status(409, { error: result.error });
            const first = result.lessons[0];
            const firstLesson = first
              ? new Date(first.scheduledStart).toLocaleDateString("en-GB", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  timeZone: isValidTimeZone(reg.timezone) ? reg.timezone : "Africa/Lagos",
                })
              : "";
            const email = await sendAndLogEmail(db, {
              recipient: reg.email,
              subject: `Your lesson times are confirmed (${reg.reference})`,
              body: `Hello ${reg.fullName},\n\nYour lessons are booked.\n\nTimes: ${times.days} at ${times.time} (${reg.timezone})\nTeacher: ${teacher.fullName}\nFirst lesson: ${firstLesson}\n\nSee your full timetable at ${appUrl}/account. Your lesson link will appear there before class. If you have no account yet, create one with this email address.\n\nShared Soundz Musical Consult`,
              kind: "lesson_times_approved",
            });
            return { ok: true, scheduleStatus: "approved", emailed: email.status === "sent" };
          }

          const error = lessonTimesError(times, prog);
          if (error) return status(400, { error });
          const clash = await findTeacherClash(
            db,
            { ...reg, preferredDays: times.days, preferredTime: times.time },
            prog,
            teacher.id,
          );
          if (clash) return status(409, { error: clashMessage(teacher.fullName, clash) });
          const note = (body.note ?? "").trim();
          const updated = await db
            .update(registrations)
            .set({
              proposedDays: times.days,
              proposedTime: times.time,
              scheduleNote: note,
              assignedTeacherId: teacher.id,
              scheduleStatus: "proposed",
              updatedAt: new Date().toISOString(),
            })
            .where(and(eq(registrations.id, reg.id), ne(registrations.scheduleStatus, "approved")))
            .returning({ id: registrations.id });
          if (updated.length === 0) {
            return status(409, { error: "These lesson times are already approved." });
          }
          const email = await sendAndLogEmail(db, {
            recipient: reg.email,
            subject: `Can you do these lesson times? (${reg.reference})`,
            body: `Hello ${reg.fullName},\n\nNo teacher is free at the times you asked for (${reg.preferredDays} at ${reg.preferredTime}). We suggest:\n\n${times.days} at ${times.time} (${reg.timezone})\nTeacher: ${teacher.fullName}\n${note ? `\n${note}\n` : ""}\nAccept these times, or choose others, at ${appUrl}/account. If you have no account yet, create one with this email address and confirm it.\n\nShared Soundz Musical Consult`,
            kind: "lesson_times_proposed",
          });
          return { ok: true, scheduleStatus: "proposed", emailed: email.status === "sent" };
        })
        .patch("/registrations/:id", {
          body: t.Object({
            enrolmentStatus: t.Optional(t.String()),
            assignedTeacherId: t.Optional(t.Union([t.String(), t.Null()])),
            adminNotes: t.Optional(t.String()),
          }),
        }, async ({ params, body, status }) => {
          const now = new Date().toISOString();
          const found = await findEnrolment(params.id);
          if (!found) return status(404, { error: "Enrolment not found." });
          const { reg } = found;
          if (body.assignedTeacherId) {
            const [teacher] = await db
              .select()
              .from(teachers)
              .where(eq(teachers.id, body.assignedTeacherId))
              .limit(1);
            if (!teacher) return status(404, { error: "Teacher not found." });
            const clash =
              found.reg.scheduleStatus === "approved"
                ? await findTeacherClash(db, found.reg, found.prog, teacher.id)
                : null;
            if (clash) return status(409, { error: clashMessage(teacher.fullName, clash) });
          }
          await db
            .update(registrations)
            .set({
              ...(body.enrolmentStatus !== undefined
                ? { enrolmentStatus: body.enrolmentStatus }
                : {}),
              ...(body.assignedTeacherId !== undefined
                ? { assignedTeacherId: body.assignedTeacherId || null }
                : {}),
              ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
              updatedAt: now,
            })
            .where(eq(registrations.id, params.id));
          const nextTeacher = body.assignedTeacherId || null;
          if (body.assignedTeacherId !== undefined && nextTeacher !== reg.assignedTeacherId) {
            await reassignLessons(db, reg.id, nextTeacher);
            if (reg.scheduleStatus === "approved" && reg.enrolmentStatus !== "cancelled") {
              await tellTeacher(db, nextTeacher, {
                appUrl,
                subject: `New student: ${reg.fullName}`,
                message: `You now teach ${reg.fullName}, ${reg.tier} ${reg.instrument}, ${reg.preferredDays} at ${reg.preferredTime} (${reg.timezone}).`,
              });
              await tellTeacher(db, reg.assignedTeacherId, {
                appUrl,
                subject: `Student moved: ${reg.fullName}`,
                message: `${reg.fullName} now has another teacher. You keep the pay for lessons you taught.`,
              });
            }
          }
          if (body.enrolmentStatus === "cancelled" && reg.enrolmentStatus !== "cancelled") {
            await sendAndLogEmail(db, {
              recipient: reg.email,
              subject: `Your course was cancelled (${reg.reference})`,
              body: `Hello ${reg.fullName},\n\nYour ${reg.tier} ${reg.instrument} course was cancelled, so there are no more lessons.${reg.paymentStatus === "paid" ? " We will contact you about your payment." : ""}\n\nIf this is a mistake, reply to this email.\n\nShared Soundz Musical Consult`,
              kind: "enrolment_cancelled",
            });
            if (reg.scheduleStatus === "approved") {
              await tellTeacher(db, reg.assignedTeacherId, {
                appUrl,
                subject: `Course cancelled: ${reg.fullName}`,
                message: `${reg.fullName}'s course was cancelled. Those times are free again, and you keep the pay for lessons already marked as done.`,
              });
            }
          }
          return { ok: true };
        })

        // Store Management
        .get("/products", async () => {
          const rows = await db.select().from(products).orderBy(desc(products.createdAt));
          return { products: rows.map(serializeProduct) };
        })
        .post("/uploads/image", {
          body: t.Object({
            image: t.File(),
          }),
        }, async ({ body, status }) => {
          try {
            const saved = await saveUploadedFile(files, body.image, "product");
            return { url: saved.relativeUrl, filename: saved.filename };
          } catch (err) {
            return status(400, {
              error: err instanceof Error ? err.message : "Image upload failed.",
            });
          }
        })
        .post("/products", {
          body: t.Object({
            name: t.String({ minLength: 2 }),
            category: t.String({ minLength: 2 }),
            description: t.String({ minLength: 5 }),
            specifications: textMap,
            images: t.Array(t.String()),
            priceNgn: t.Integer({ minimum: 0 }),
            priceUsd: t.Integer({ minimum: 0 }),
            stock: t.Integer({ minimum: 0 }),
            featured: t.Boolean(),
            active: t.Boolean(),
          }),
        }, async ({ body }) => {
          const id = `prod_${crypto.randomUUID().slice(0, 12)}`;
          const slug = `${slugify(body.name)}-${id.slice(-4)}`;
          const now = new Date().toISOString();
          await db.insert(products).values({
            id,
            slug,
            name: body.name.trim(),
            category: body.category,
            description: body.description.trim(),
            specifications: JSON.stringify(body.specifications),
            images: JSON.stringify(
              body.images.length > 0 ? body.images : ["/images/accessories.jpg"],
            ),
            priceNgn: body.priceNgn,
            priceUsd: body.priceUsd,
            stock: body.stock,
            featured: body.featured,
            active: body.active,
            createdAt: now,
            updatedAt: now,
          });
          const [created] = await db.select().from(products).where(eq(products.id, id));
          return { product: created ? serializeProduct(created) : null };
        })
        .put("/products/:id", {
          body: t.Object({
            name: t.String({ minLength: 2 }),
            category: t.String({ minLength: 2 }),
            description: t.String({ minLength: 5 }),
            specifications: textMap,
            images: t.Array(t.String()),
            priceNgn: t.Integer({ minimum: 0 }),
            priceUsd: t.Integer({ minimum: 0 }),
            stock: t.Integer({ minimum: 0 }),
            featured: t.Boolean(),
            active: t.Boolean(),
          }),
        }, async ({ params, body }) => {
          const now = new Date().toISOString();
          await db
            .update(products)
            .set({
              name: body.name.trim(),
              category: body.category,
              description: body.description.trim(),
              specifications: JSON.stringify(body.specifications),
              images: JSON.stringify(
                body.images.length > 0 ? body.images : ["/images/accessories.jpg"],
              ),
              priceNgn: body.priceNgn,
              priceUsd: body.priceUsd,
              stock: body.stock,
              featured: body.featured,
              active: body.active,
              updatedAt: now,
            })
            .where(eq(products.id, params.id));
          const [updated] = await db
            .select()
            .from(products)
            .where(eq(products.id, params.id));
          return { product: updated ? serializeProduct(updated) : null };
        })
        .delete("/products/:id", async ({ params }) => {
          await db.delete(products).where(eq(products.id, params.id));
          return { ok: true };
        })
        .get("/orders", async () => {
          const rows = await db.select().from(orders).orderBy(desc(orders.createdAt));
          return {
            orders: rows.map((o) => ({
              ...o,
              items: JSON.parse(o.items),
            })),
          };
        })
        .patch("/orders/:id", {
          body: t.Object({
            orderStatus: t.Optional(t.String()),
            trackingNotes: t.Optional(t.String()),
          }),
        }, async ({ params, body }) => {
          const now = new Date().toISOString();
          await db
            .update(orders)
            .set({
              ...(body.orderStatus !== undefined ? { orderStatus: body.orderStatus } : {}),
              ...(body.trackingNotes !== undefined
                ? { trackingNotes: body.trackingNotes }
                : {}),
              updatedAt: now,
            })
            .where(eq(orders.id, params.id));
          return { ok: true };
        })

        // Recruitment Management
        .get("/applications", async () => {
          const rows = await db
            .select()
            .from(teacherApplications)
            .orderBy(desc(teacherApplications.createdAt));
          return { applications: rows };
        })
        .get("/applications/:id/cv", async ({ params, status, set }) => {
          const rows = await db
            .select()
            .from(teacherApplications)
            .where(eq(teacherApplications.id, params.id))
            .limit(1);
          const application = rows[0];
          if (!application) return status(404, { error: "Application not found." });

          const cv = await files.read("cvs", application.cvUrl);
          if (!cv) return status(404, { error: "This CV file is no longer stored." });

          set.headers["content-disposition"] = `attachment; filename="${application.cvFilename}"`;
          return cv;
        })
        .patch("/applications/:id", {
          body: t.Object({
            status: t.Optional(t.String()),
            interviewNotes: t.Optional(t.String()),
            interviewDecision: t.Optional(t.String()),
          }),
        }, async ({ params, body, status }) => {
          const rows = await db
            .select()
            .from(teacherApplications)
            .where(eq(teacherApplications.id, params.id))
            .limit(1);
          const appRow = rows[0];
          if (!appRow) return status(404, { error: "Application not found." });

          const now = new Date().toISOString();
          await db
            .update(teacherApplications)
            .set({
              ...(body.status !== undefined ? { status: body.status } : {}),
              ...(body.interviewNotes !== undefined
                ? { interviewNotes: body.interviewNotes }
                : {}),
              ...(body.interviewDecision !== undefined
                ? { interviewDecision: body.interviewDecision }
                : {}),
              updatedAt: now,
            })
            .where(eq(teacherApplications.id, params.id));

          // If approved, add to teachers roster if not already present
          if (body.status === "approved") {
            const existingTeacher = await db
              .select({ id: teachers.id })
              .from(teachers)
              .where(eq(teachers.email, appRow.email))
              .limit(1);
            if (existingTeacher.length === 0) {
              await db.insert(teachers).values({
                id: `tch_${crypto.randomUUID().slice(0, 10)}`,
                applicationId: appRow.id,
                fullName: appRow.fullName,
                email: appRow.email,
                phone: appRow.phone,
                country: appRow.country,
                instrumentSpecialisation: appRow.instrumentSpecialisation,
                qualifications: `${appRow.educationalQualifications} | ${appRow.musicCertifications}`,
                biography: appRow.biography,
                portfolioUrl: appRow.portfolioUrl.startsWith("https://") ? appRow.portfolioUrl : "",
                active: true,
                createdAt: now,
              });
              await sendAndLogEmail(db, {
                recipient: appRow.email,
                subject: "Welcome to the Shared Soundz teaching team",
                body: `Hello ${appRow.fullName},\n\nYour application was approved. Create your teacher account with this email address, confirm it, then add your photo and the times you can teach:\n\n${appUrl}/login?mode=register&as=teacher\n\nFamilies can book you as soon as your times are in.\n\nShared Soundz Musical Consult`,
                kind: "teacher_approved",
              });
            }
          }

          return { ok: true };
        })
        .get("/teachers", async () => {
          const [rows, rated, booked, confirmed] = await Promise.all([
            db.select().from(teachers).orderBy(desc(teachers.createdAt)),
            ratings(db),
            db
              .select({ teacherId: registrations.assignedTeacherId })
              .from(registrations)
              .where(
                and(eq(registrations.paymentStatus, "paid"), ne(registrations.enrolmentStatus, "cancelled")),
              ),
            db.select({ id: users.id, ok: users.emailVerified }).from(users).where(eq(users.role, "teacher")),
          ]);
          const verified = new Map(confirmed.map((u) => [u.id, u.ok]));
          return {
            teachers: rows.map((tr) => ({
              ...tr,
              instruments: instrumentsOf(tr, []),
              missing: missingFromProfile(tr),
              bookable: isBookable(tr),
              emailConfirmed: tr.userId ? (verified.get(tr.userId) ?? false) : null,
              rating: rated.get(tr.id)?.rating ?? null,
              reviews: rated.get(tr.id)?.reviews ?? 0,
              students: booked.filter((b) => b.teacherId === tr.id).length,
            })),
          };
        })
        .patch("/teachers/:id", {
          body: t.Object({
            active: t.Optional(t.Boolean()),
            // "draft" sends a profile back to be changed
            reviewStatus: t.Optional(t.Union([t.Literal("approved"), t.Literal("draft")])),
            note: t.Optional(t.String({ maxLength: 500 })),
          }),
        }, async ({ params, body, status }) => {
          const [teacher] = await db.select().from(teachers).where(eq(teachers.id, params.id)).limit(1);
          if (!teacher) return status(404, { error: "Teacher not found." });
          await db
            .update(teachers)
            .set({
              active: body.active ?? teacher.active,
              reviewStatus: body.reviewStatus ?? teacher.reviewStatus,
            })
            .where(eq(teachers.id, teacher.id));
          if (body.reviewStatus && body.reviewStatus !== teacher.reviewStatus) {
            const note = body.note?.trim();
            await tellTeacher(
              db,
              teacher.id,
              body.reviewStatus === "approved"
                ? {
                    appUrl,
                    subject: "Your teacher profile is approved",
                    message: "Your profile is approved. Families can now book you.",
                  }
                : {
                    appUrl,
                    subject: "Your teacher profile needs a change",
                    message: `Your profile needs a change before we can approve it.${note ? ` ${note}` : ""}`,
                  },
            );
          }
          return { ok: true };
        })
        .delete("/teachers/:id", async ({ params, status }) => {
          const [teacher] = await db.select().from(teachers).where(eq(teachers.id, params.id)).limit(1);
          if (!teacher) return status(404, { error: "Teacher not found." });
          const [lesson] = await db
            .select({ id: lessonSessions.id })
            .from(lessonSessions)
            .where(eq(lessonSessions.teacherId, teacher.id))
            .limit(1);
          const [student] = await db
            .select({ id: registrations.id })
            .from(registrations)
            .where(eq(registrations.assignedTeacherId, teacher.id))
            .limit(1);
          const [paid] = await db
            .select({ id: payouts.id })
            .from(payouts)
            .where(eq(payouts.teacherId, teacher.id))
            .limit(1);
          if (lesson || student || paid) {
            return status(409, {
              error: "This teacher has students or pay on record. Turn the profile off instead.",
            });
          }
          await db.delete(teachers).where(eq(teachers.id, teacher.id));
          // The sign-in stays, as an ordinary account, so any orders of theirs are not lost
          if (teacher.userId) {
            await db.update(users).set({ role: "student" }).where(eq(users.id, teacher.userId));
          }
          return { ok: true };
        })

        // What teachers have earned, and the withdrawals to pay
        .get("/money", async () => {
          await payoutService.refresh();
          const [statements, percent, paid] = await Promise.all([
            teacherStatements(db),
            platformPercent(db),
            db.select().from(payments).where(eq(payments.status, "paid")),
          ]);
          const income: Array<{ month: string; currency: string; courses: number; store: number }> = [];
          for (const p of paid) {
            const month = monthOf(p.verifiedAt ?? p.createdAt);
            let row = income.find((x) => x.month === month && x.currency === p.currency);
            if (!row) income.push((row = { month, currency: p.currency, courses: 0, store: 0 }));
            if (p.kind === "order") row.store += p.amount;
            else row.courses += p.amount;
          }
          income.sort((a, b) => b.month.localeCompare(a.month));
          return {
            statements,
            owedToTeachers: await owedToTeachers(db, statements),
            platformPercent: percent,
            income,
            sendsWithBachs: payoutService.isAutomatic(),
          };
        })
        .put("/platform-percent", {
          body: t.Object({ percent: t.Integer({ minimum: 0, maximum: 90 }) }),
        }, async ({ body }) => {
          const row = { value: String(body.percent), updatedAt: new Date().toISOString() };
          // Courses paid before now keep the share they were sold with
          const old = await platformPercent(db);
          await db
            .update(registrations)
            .set({ platformPercent: old })
            .where(and(eq(registrations.paymentStatus, "paid"), isNull(registrations.platformPercent)));
          await db
            .insert(siteSettings)
            .values({ key: PLATFORM_PERCENT_KEY, ...row })
            .onConflictDoUpdate({ target: siteSettings.key, set: row });
          return { ok: true, platformPercent: body.percent };
        })
        .patch("/payouts/:id", {
          body: t.Object({
            status: t.Union([t.Literal("paid"), t.Literal("failed")]),
            note: t.Optional(t.String({ maxLength: 300 })),
          }),
        }, async ({ params, body, status }) => {
          const note = body.note?.trim() ?? "";
          const problem = await payoutService.settleByHand(params.id, body.status, note);
          if (problem) return status(409, { error: problem });
          return { ok: true };
        })
        .post("/payouts/:id/send", async ({ params, status }) => {
          const payout = await payoutService.start(params.id);
          if (!payout) return status(409, { error: "This withdrawal has already been dealt with." });
          if (payout.status === "requested") {
            return status(409, { error: payout.note || "Bachs cannot send this one. Pay it yourself." });
          }
          return { ok: true, status: payout.status };
        })

        // Payments, Enquiries, FAQs, Settings, Emails, Database Backup
        .get("/payments", async () => {
          const rows = await db.select().from(payments).orderBy(desc(payments.createdAt));
          return { payments: rows };
        })
        .get("/enquiries", async () => {
          const rows = await db.select().from(enquiries).orderBy(desc(enquiries.createdAt));
          return { enquiries: rows };
        })
        .patch("/enquiries/:id", {
          body: t.Object({
            status: t.Optional(t.String()),
            adminNotes: t.Optional(t.String()),
          }),
        }, async ({ params, body }) => {
          await db
            .update(enquiries)
            .set({
              ...(body.status !== undefined ? { status: body.status } : {}),
              ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
            })
            .where(eq(enquiries.id, params.id));
          return { ok: true };
        })
        .get("/faqs", async () => {
          const rows = await db.select().from(faqs).orderBy(asc(faqs.sortOrder));
          return { faqs: rows };
        })
        .post("/faqs", {
          body: t.Object({
            category: t.String({ minLength: 2 }),
            question: t.String({ minLength: 4 }),
            answer: t.String({ minLength: 4 }),
            sortOrder: t.Optional(t.Integer()),
            active: t.Optional(t.Boolean()),
          }),
        }, async ({ body }) => {
          const id = `faq_${crypto.randomUUID().slice(0, 10)}`;
          const now = new Date().toISOString();
          await db.insert(faqs).values({
            id,
            category: body.category.trim(),
            question: body.question.trim(),
            answer: body.answer.trim(),
            sortOrder: body.sortOrder ?? 10,
            active: body.active ?? true,
            updatedAt: now,
          });
          return { ok: true, id };
        })
        .put("/faqs/:id", {
          body: t.Object({
            category: t.String({ minLength: 2 }),
            question: t.String({ minLength: 4 }),
            answer: t.String({ minLength: 4 }),
            sortOrder: t.Integer(),
            active: t.Boolean(),
          }),
        }, async ({ params, body }) => {
          const now = new Date().toISOString();
          await db
            .update(faqs)
            .set({
              category: body.category.trim(),
              question: body.question.trim(),
              answer: body.answer.trim(),
              sortOrder: body.sortOrder,
              active: body.active,
              updatedAt: now,
            })
            .where(eq(faqs.id, params.id));
          return { ok: true };
        })
        .delete("/faqs/:id", async ({ params }) => {
          await db.delete(faqs).where(eq(faqs.id, params.id));
          return { ok: true };
        })
        .get("/settings", async () => {
          const settings = await getSettingsMap(db);
          return { settings };
        })
        .put("/settings", {
          body: t.Object({
            settings: textMap,
          }),
        }, async ({ body }) => {
          const now = new Date().toISOString();
          for (const [key, value] of Object.entries(body.settings)) {
            if (key === PLATFORM_PERCENT_KEY) continue; // has its own route, which protects old bookings
            await db
              .insert(siteSettings)
              .values({ key, value, updatedAt: now })
              .onConflictDoUpdate({
                target: siteSettings.key,
                set: { value, updatedAt: now },
              });
          }
          const settings = await getSettingsMap(db);
          return { settings };
        })
        .get("/emails", async () => {
          const rows = await db
            .select()
            .from(emailLogs)
            .orderBy(desc(emailLogs.createdAt))
            .limit(100);
          return { emails: rows };
        })
        .get("/backup", async ({ status, set }) => {
          const copy = await backup();
          if (!copy) return status(404, { error: "There is no stored database to back up." });
          const name = `shared-soundz-backup-${new Date().toISOString().slice(0, 10)}.${copy.extension}`;
          set.headers["content-disposition"] = `attachment; filename="${name}"`;
          set.headers["content-type"] = "application/octet-stream";
          return new Response(copy.data);
        }),
    );

  return app;
}

export type SharedSoundzApp = ReturnType<typeof buildApp>;
