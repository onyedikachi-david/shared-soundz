import { emailLogs, type SharedSoundzDb } from "@shared-soundz/db";

export interface SendEmailInput {
  recipient: string;
  subject: string;
  body: string;
  kind:
    | "registration_confirmed"
    | "admin_new_registration"
    | "order_confirmed"
    | "admin_new_order"
    | "teacher_application_ack"
    | "admin_new_application"
    | "admin_new_enquiry"
    | "email_verification"
    | "lesson_times_approved"
    | "lesson_times_proposed"
    | "admin_lesson_times_reply"
    | "lesson_moved"
    | "lesson_move_declined"
    | "admin_lesson_move_request"
  | "enrolment_cancelled"
  | "teacher_approved"
  | "teacher_notice"
  | "teacher_bank_changed"
  | "lesson_tick_reminder"
  | "admin_new_teacher"
  | "admin_withdrawal";
}

export async function sendAndLogEmail(
  db: SharedSoundzDb,
  input: SendEmailInput,
): Promise<{ status: "sent" | "logged_locally" | "failed" }> {
  const now = new Date().toISOString();
  const id = `eml_${crypto.randomUUID().slice(0, 12)}`;
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpFrom =
    process.env.SMTP_FROM?.trim() ||
    "Shared Soundz Musical Consult <hello@sharedsoundz.com>";

  let status: "sent" | "logged_locally" | "failed" = "logged_locally";
  let errorMessage = "";

  const brevoKey = process.env.BREVO_API_KEY?.trim();

  if (brevoKey) {
    try {
      await sendWithBrevo(brevoKey, smtpFrom, input);
      status = "sent";
    } catch (err) {
      status = "failed";
      errorMessage = err instanceof Error ? err.message : String(err);
    }
  } else if (smtpHost && smtpUser && smtpPass) {
    try {
      const { default: nodemailer } = await import("nodemailer");
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from: smtpFrom,
        to: input.recipient,
        subject: input.subject,
        text: input.body,
      });
      status = "sent";
    } catch (err) {
      status = "failed";
      errorMessage = err instanceof Error ? err.message : String(err);
    }
  }

  await db.insert(emailLogs).values({
    id,
    recipient: input.recipient,
    subject: input.subject,
    body: input.body,
    kind: input.kind,
    status,
    error: errorMessage,
    createdAt: now,
  });

  return { status };
}

/** Sends over HTTPS, for hosts such as Cloudflare and Render that restrict SMTP. */
async function sendWithBrevo(apiKey: string, from: string, input: SendEmailInput): Promise<void> {
  const named = /^\s*"?(.*?)"?\s*<(.+)>\s*$/.exec(from);
  const sender = named ? { name: named[1], email: named[2] } : { email: from };
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender,
      to: [{ email: input.recipient }],
      subject: input.subject,
      textContent: input.body,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Brevo refused the email (${response.status}): ${(await response.text()).slice(0, 300)}`);
  }
}

export function getAdminNotificationEmail(): string {
  return process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || "admin@sharedsoundz.com";
}
