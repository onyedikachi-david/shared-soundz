export type Columns = Array<{ name: string }>;

/**
 * Every step that brings a database, new or old, up to date. Each yielded string is SQL to run;
 * a PRAGMA table_info step gets its rows back. Written once so that every kind of
 * database we run on stays the same.
 */
export function* schemaSteps(): Generator<string, void, Columns> {
  yield `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      phone TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
      email_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_verifications (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS programmes (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      instrument TEXT NOT NULL,
      tier TEXT NOT NULL,
      title TEXT NOT NULL,
      overview TEXT NOT NULL,
      learning_objectives TEXT NOT NULL,
      duration TEXT NOT NULL,
      lesson_frequency TEXT NOT NULL,
      class_format TEXT NOT NULL,
      benefits TEXT NOT NULL,
      requirements TEXT NOT NULL,
      fee_ngn INTEGER NOT NULL,
      fee_usd INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id TEXT PRIMARY KEY,
      application_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      instrument_specialisation TEXT NOT NULL,
      qualifications TEXT NOT NULL,
      biography TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      programme_id TEXT NOT NULL REFERENCES programmes(id),
      instrument TEXT NOT NULL,
      tier TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      timezone TEXT NOT NULL,
      previous_experience TEXT NOT NULL,
      preferred_days TEXT NOT NULL,
      preferred_time TEXT NOT NULL,
      additional_info TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL DEFAULT 'NGN',
      amount INTEGER NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      enrolment_status TEXT NOT NULL DEFAULT 'awaiting_payment',
      assigned_teacher_id TEXT REFERENCES teachers(id) ON DELETE SET NULL,
      admin_notes TEXT NOT NULL DEFAULT '',
      schedule_status TEXT NOT NULL DEFAULT 'requested',
      proposed_days TEXT NOT NULL DEFAULT '',
      proposed_time TEXT NOT NULL DEFAULT '',
      schedule_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      specifications TEXT NOT NULL,
      images TEXT NOT NULL,
      price_ngn INTEGER NOT NULL,
      price_usd INTEGER NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL,
      shipping_zone TEXT NOT NULL,
      shipping_fee INTEGER NOT NULL,
      subtotal INTEGER NOT NULL,
      total INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'NGN',
      items TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      order_status TEXT NOT NULL DEFAULT 'awaiting_payment',
      tracking_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'bachs',
      provider_checkout_id TEXT NOT NULL DEFAULT '',
      currency TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      customer_email TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      gateway_reference TEXT NOT NULL DEFAULT '',
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      event_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'bachs',
      event_type TEXT NOT NULL,
      payment_reference TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teacher_applications (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      country TEXT NOT NULL,
      instrument_specialisation TEXT NOT NULL,
      teaching_experience TEXT NOT NULL,
      educational_qualifications TEXT NOT NULL,
      music_certifications TEXT NOT NULL,
      biography TEXT NOT NULL,
      cv_url TEXT NOT NULL,
      cv_filename TEXT NOT NULL,
      portfolio_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'submitted',
      interview_notes TEXT NOT NULL DEFAULT '',
      interview_decision TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faqs (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_sessions (
      id TEXT PRIMARY KEY,
      registration_id TEXT NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      session_number INTEGER NOT NULL,
      week_number INTEGER NOT NULL,
      topic TEXT NOT NULL,
      scheduled_start TEXT NOT NULL,
      scheduled_end TEXT NOT NULL,
      allotted_minutes INTEGER NOT NULL DEFAULT 45,
      meet_url TEXT NOT NULL,
      meet_space_name TEXT NOT NULL DEFAULT '',
      meet_provider_mode TEXT NOT NULL DEFAULT 'unassigned',
      original_start TEXT NOT NULL DEFAULT '',
      requested_start TEXT NOT NULL DEFAULT '',
      move_note TEXT NOT NULL DEFAULT '',
      student_marked_done INTEGER NOT NULL DEFAULT 0,
      student_marked_at TEXT,
      meet_joined_at TEXT,
      meet_verified_minutes INTEGER,
      meet_verification_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lesson_sessions_reg
      ON lesson_sessions (registration_id, session_number);
  
    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      hits INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stored_files (
      path TEXT NOT NULL,
      part INTEGER NOT NULL,
      content_type TEXT NOT NULL,
      data BLOB NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (path, part)
    );
  `;

  // Additive changes for databases created by earlier versions
  const paymentCols = yield "PRAGMA table_info(payments)";
  if (!paymentCols.some((c) => c.name === "provider_checkout_id")) {
    yield "ALTER TABLE payments ADD COLUMN provider_checkout_id TEXT NOT NULL DEFAULT ''";
  }
  yield "CREATE INDEX IF NOT EXISTS idx_payments_provider_checkout_id ON payments (provider_checkout_id)";

  const userCols = yield "PRAGMA table_info(users)";
  if (!userCols.some((c) => c.name === "email_verified")) {
    yield "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0";
  }

  const regCols = yield "PRAGMA table_info(registrations)";
  if (!regCols.some((c) => c.name === "schedule_status")) {
    // Terms booked before approval existed keep their lessons
    yield `
      BEGIN;
      ALTER TABLE registrations ADD COLUMN schedule_status TEXT NOT NULL DEFAULT 'requested';
      ALTER TABLE registrations ADD COLUMN proposed_days TEXT NOT NULL DEFAULT '';
      ALTER TABLE registrations ADD COLUMN proposed_time TEXT NOT NULL DEFAULT '';
      ALTER TABLE registrations ADD COLUMN schedule_note TEXT NOT NULL DEFAULT '';
      UPDATE registrations SET schedule_status = 'approved'
      WHERE id IN (SELECT registration_id FROM lesson_sessions);
      COMMIT;
    `;
  }

  if (!regCols.some((c) => c.name === "hold_until")) {
    yield "ALTER TABLE registrations ADD COLUMN hold_until TEXT NOT NULL DEFAULT ''";
  }
  if (!regCols.some((c) => c.name === "platform_percent")) {
    yield "ALTER TABLE registrations ADD COLUMN platform_percent INTEGER";
  }

  const teacherCols = yield "PRAGMA table_info(teachers)";
  for (const [name, type] of [
    ["user_id", "TEXT"],
    ["review_status", "TEXT NOT NULL DEFAULT 'approved'"],
    ["photo_url", "TEXT NOT NULL DEFAULT ''"],
    ["portfolio_url", "TEXT NOT NULL DEFAULT ''"],
    ["meeting_url", "TEXT NOT NULL DEFAULT ''"],
    ["timezone", "TEXT NOT NULL DEFAULT 'Africa/Lagos'"],
    ["availability", "TEXT NOT NULL DEFAULT '[]'"],
    ["bank_name", "TEXT NOT NULL DEFAULT ''"],
    ["bank_code", "TEXT NOT NULL DEFAULT ''"],
    ["account_number", "TEXT NOT NULL DEFAULT ''"],
    ["account_name", "TEXT NOT NULL DEFAULT ''"],
    ["instruments", "TEXT NOT NULL DEFAULT '[]'"],
    ["payout_account", "TEXT NOT NULL DEFAULT ''"],
  ] as const) {
    if (!teacherCols.some((c) => c.name === name)) {
      yield `ALTER TABLE teachers ADD COLUMN ${name} ${type}`;
    }
  }
  yield `
    CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_user ON teachers (user_id);

    CREATE TABLE IF NOT EXISTS teacher_reviews (
      registration_id TEXT PRIMARY KEY REFERENCES registrations(id) ON DELETE CASCADE,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teacher_notices (
      id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payouts (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      teacher_id TEXT NOT NULL REFERENCES teachers(id),
      month TEXT NOT NULL,
      currency TEXT NOT NULL,
      lessons INTEGER NOT NULL,
      gross INTEGER NOT NULL,
      fee INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'requested',
      bank_name TEXT NOT NULL,
      bank_code TEXT NOT NULL DEFAULT '',
      account_number TEXT NOT NULL,
      account_name TEXT NOT NULL,
      provider_id TEXT NOT NULL DEFAULT '',
      transfer_id TEXT NOT NULL DEFAULT '',
      attempt INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (teacher_id, month, currency)
    );
  `;

  const lessonCols = yield "PRAGMA table_info(lesson_sessions)";
  if (!lessonCols.some((c) => c.name === "reminded_at")) {
    yield "ALTER TABLE lesson_sessions ADD COLUMN reminded_at TEXT";
  }
  if (!lessonCols.some((c) => c.name === "teacher_id")) {
    yield `
      BEGIN;
      ALTER TABLE lesson_sessions ADD COLUMN teacher_id TEXT;
      UPDATE lesson_sessions SET teacher_id = (
        SELECT assigned_teacher_id FROM registrations WHERE id = lesson_sessions.registration_id
      );
      COMMIT;
    `;
  }
  yield "CREATE INDEX IF NOT EXISTS idx_lesson_sessions_teacher ON lesson_sessions (teacher_id, scheduled_start)";
  for (const name of ["original_start", "requested_start", "move_note"]) {
    if (!lessonCols.some((c) => c.name === name)) {
      yield `ALTER TABLE lesson_sessions ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`;
    }
  }

  // Earlier versions stored invented Google Meet codes under this mode; none of them were real rooms.
  yield `
    UPDATE lesson_sessions
    SET meet_url = '', meet_space_name = '', meet_provider_mode = 'unassigned'
    WHERE meet_provider_mode = 'sandbox'
  `;
}

/** Whether a step wants rows back, rather than only changing the database. */
export const isRead = (sql: string) => sql.startsWith("PRAGMA table_info");
