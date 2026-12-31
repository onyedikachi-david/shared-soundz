import { blob, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("student"), // admin | student | teacher
  phone: text("phone").notNull().default(""),
  country: text("country").notNull().default(""),
  timezone: text("timezone").notNull().default("Africa/Lagos"),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

export const emailVerifications = sqliteTable("email_verifications", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  token: text("token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
});

export const programmes = sqliteTable("programmes", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  instrument: text("instrument").notNull(), // piano | violin
  tier: text("tier").notNull(), // beginner | intermediate | premium
  title: text("title").notNull(),
  overview: text("overview").notNull(),
  learningObjectives: text("learning_objectives").notNull(), // JSON string[]
  duration: text("duration").notNull(),
  lessonFrequency: text("lesson_frequency").notNull(),
  classFormat: text("class_format").notNull(),
  benefits: text("benefits").notNull(), // JSON string[]
  requirements: text("requirements").notNull(), // JSON string[]
  feeNgn: integer("fee_ngn").notNull(),
  feeUsd: integer("fee_usd").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const teachers = sqliteTable("teachers", {
  id: text("id").primaryKey(),
  applicationId: text("application_id"),
  fullName: text("full_name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull(),
  country: text("country").notNull(),
  instrumentSpecialisation: text("instrument_specialisation").notNull(),
  qualifications: text("qualifications").notNull(),
  biography: text("biography").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true), // the school's off switch
  userId: text("user_id"),
  reviewStatus: text("review_status").notNull().default("approved"), // draft | submitted | approved
  instruments: text("instruments").notNull().default("[]"), // JSON string[]
  photoUrl: text("photo_url").notNull().default(""),
  portfolioUrl: text("portfolio_url").notNull().default(""),
  meetingUrl: text("meeting_url").notNull().default(""), // their own lesson room
  timezone: text("timezone").notNull().default("Africa/Lagos"),
  availability: text("availability").notNull().default("[]"), // JSON "day-hour" in their time zone
  bankName: text("bank_name").notNull().default(""),
  bankCode: text("bank_code").notNull().default(""),
  accountNumber: text("account_number").notNull().default(""),
  accountName: text("account_name").notNull().default(""),
  payoutAccount: text("payout_account").notNull().default(""), // their Bachs sub account, "live:acct_…"
  createdAt: text("created_at").notNull(),
});

export const teacherReviews = sqliteTable("teacher_reviews", {
  registrationId: text("registration_id")
    .primaryKey()
    .references(() => registrations.id, { onDelete: "cascade" }),
  teacherId: text("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  comment: text("comment").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const teacherNotices = sqliteTable("teacher_notices", {
  id: text("id").primaryKey(),
  teacherId: text("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  readAt: text("read_at"),
  createdAt: text("created_at").notNull(),
});

/** One withdrawal: everything a teacher earned in one month, in one currency. */
export const payouts = sqliteTable(
  "payouts",
  {
    id: text("id").primaryKey(),
    reference: text("reference").notNull().unique(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => teachers.id),
    month: text("month").notNull(), // 2027-01
    currency: text("currency").notNull(),
    lessons: integer("lessons").notNull(),
    gross: integer("gross").notNull(),
    fee: integer("fee").notNull(), // what the school keeps
    amount: integer("amount").notNull(), // what the teacher gets
    status: text("status").notNull().default("requested"), // requested | processing | paid | failed
    bankName: text("bank_name").notNull(),
    bankCode: text("bank_code").notNull().default(""),
    accountNumber: text("account_number").notNull(),
    accountName: text("account_name").notNull(),
    providerId: text("provider_id").notNull().default(""),
    transferId: text("transfer_id").notNull().default(""), // set once the money is in their sub account
    attempt: integer("attempt").notNull().default(0),
    note: text("note").notNull().default(""),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [unique().on(table.teacherId, table.month, table.currency)],
);

export const registrations = sqliteTable("registrations", {
  id: text("id").primaryKey(),
  reference: text("reference").notNull().unique(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  programmeId: text("programme_id")
    .notNull()
    .references(() => programmes.id),
  instrument: text("instrument").notNull(),
  tier: text("tier").notNull(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  country: text("country").notNull(),
  timezone: text("timezone").notNull(),
  previousExperience: text("previous_experience").notNull(),
  preferredDays: text("preferred_days").notNull(),
  preferredTime: text("preferred_time").notNull(),
  additionalInfo: text("additional_info").notNull().default(""),
  currency: text("currency").notNull().default("NGN"),
  amount: integer("amount").notNull(),
  paymentStatus: text("payment_status").notNull().default("pending"), // pending | paid | failed | refunded
  enrolmentStatus: text("enrolment_status").notNull().default("awaiting_payment"), // awaiting_payment | confirmed | active | completed | cancelled
  assignedTeacherId: text("assigned_teacher_id").references(() => teachers.id, {
    onDelete: "set null",
  }),
  adminNotes: text("admin_notes").notNull().default(""),
  // Lessons are only booked once the times are approved
  scheduleStatus: text("schedule_status").notNull().default("requested"), // requested | proposed | approved
  proposedDays: text("proposed_days").notNull().default(""),
  proposedTime: text("proposed_time").notNull().default(""),
  scheduleNote: text("schedule_note").notNull().default(""), // shown to the student
  holdUntil: text("hold_until").notNull().default(""), // the chosen teacher's times are kept until then
  platformPercent: integer("platform_percent"), // the school's share, fixed when the course is paid
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const products = sqliteTable("products", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  specifications: text("specifications").notNull(), // JSON Record<string, string>
  images: text("images").notNull(), // JSON string[]
  priceNgn: integer("price_ngn").notNull(),
  priceUsd: integer("price_usd").notNull(),
  stock: integer("stock").notNull().default(0),
  featured: integer("featured", { mode: "boolean" }).notNull().default(false),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  reference: text("reference").notNull().unique(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  customerName: text("customer_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  address: text("address").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  country: text("country").notNull(),
  shippingZone: text("shipping_zone").notNull(),
  shippingFee: integer("shipping_fee").notNull(),
  subtotal: integer("subtotal").notNull(),
  total: integer("total").notNull(),
  currency: text("currency").notNull().default("NGN"),
  items: text("items").notNull(), // JSON array of { productId, name, quantity, unitPrice }
  paymentStatus: text("payment_status").notNull().default("pending"),
  orderStatus: text("order_status").notNull().default("awaiting_payment"),
  trackingNotes: text("tracking_notes").notNull().default(""),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  reference: text("reference").notNull().unique(),
  kind: text("kind").notNull(), // registration | order
  entityId: text("entity_id").notNull(),
  provider: text("provider").notNull().default("bachs"), // bachs
  providerCheckoutId: text("provider_checkout_id").notNull().default(""),
  currency: text("currency").notNull(),
  amount: integer("amount").notNull(),
  status: text("status").notNull().default("pending"), // pending | paid | failed | refunded
  customerEmail: text("customer_email").notNull(),
  customerName: text("customer_name").notNull(),
  gatewayReference: text("gateway_reference").notNull().default(""),
  metadata: text("metadata").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
  verifiedAt: text("verified_at"),
});

export const paymentWebhookEvents = sqliteTable("payment_webhook_events", {
  eventId: text("event_id").primaryKey(),
  provider: text("provider").notNull().default("bachs"),
  eventType: text("event_type").notNull(),
  paymentReference: text("payment_reference").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const teacherApplications = sqliteTable("teacher_applications", {
  id: text("id").primaryKey(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  country: text("country").notNull(),
  instrumentSpecialisation: text("instrument_specialisation").notNull(),
  teachingExperience: text("teaching_experience").notNull(),
  educationalQualifications: text("educational_qualifications").notNull(),
  musicCertifications: text("music_certifications").notNull(),
  biography: text("biography").notNull(),
  cvUrl: text("cv_url").notNull(),
  cvFilename: text("cv_filename").notNull(),
  portfolioUrl: text("portfolio_url").notNull().default(""),
  status: text("status").notNull().default("submitted"),
  interviewNotes: text("interview_notes").notNull().default(""),
  interviewDecision: text("interview_decision").notNull().default(""),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const enquiries = sqliteTable("enquiries", {
  id: text("id").primaryKey(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("new"), // new | replied | archived
  adminNotes: text("admin_notes").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const faqs = sqliteTable("faqs", {
  id: text("id").primaryKey(),
  category: text("category").notNull(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  updatedAt: text("updated_at").notNull(),
});

export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const emailLogs = sqliteTable("email_logs", {
  id: text("id").primaryKey(),
  recipient: text("recipient").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  kind: text("kind").notNull(),
  status: text("status").notNull(), // sent | logged_locally | failed
  error: text("error").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const lessonSessions = sqliteTable("lesson_sessions", {
  id: text("id").primaryKey(),
  registrationId: text("registration_id")
    .notNull()
    .references(() => registrations.id, { onDelete: "cascade" }),
  sessionNumber: integer("session_number").notNull(),
  weekNumber: integer("week_number").notNull(),
  topic: text("topic").notNull(),
  scheduledStart: text("scheduled_start").notNull(),
  scheduledEnd: text("scheduled_end").notNull(),
  allottedMinutes: integer("allotted_minutes").notNull().default(45),
  meetUrl: text("meet_url").notNull(),
  meetSpaceName: text("meet_space_name").notNull().default(""),
  meetProviderMode: text("meet_provider_mode").notNull().default("unassigned"), // google_workspace | manual | unassigned
  originalStart: text("original_start").notNull().default(""), // set once a lesson has been moved
  teacherId: text("teacher_id"), // who teaches, and is paid for, this lesson
  remindedAt: text("reminded_at"), // the student was last asked to tick it
  requestedStart: text("requested_start").notNull().default(""), // the student asks to move it here
  moveNote: text("move_note").notNull().default(""),
  studentMarkedDone: integer("student_marked_done", { mode: "boolean" }).notNull().default(false),
  studentMarkedAt: text("student_marked_at"),
  meetJoinedAt: text("meet_joined_at"),
  meetVerifiedMinutes: integer("meet_verified_minutes"),
  meetVerificationStatus: text("meet_verification_status").notNull().default("pending"), // pending | in_progress | verified | short_session | unverified
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  hits: integer("hits").notNull(),
  resetAt: integer("reset_at").notNull(), // milliseconds since 1970
});

/** Uploads, on hosts without a lasting disk. Elsewhere they are files under UPLOAD_DIR. */
export const storedFiles = sqliteTable("stored_files", {
  path: text("path").notNull(),
  part: integer("part").notNull(), // large files are split, because hosts limit the size of a row
  contentType: text("content_type").notNull(),
  data: blob("data", { mode: "buffer" }).notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [primaryKey({ columns: [table.path, table.part] })]);
