import nodemailer from "nodemailer";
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
    | "admin_lesson_move_request";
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

  if (smtpHost && smtpUser && smtpPass) {
    try {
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

export function getAdminNotificationEmail(): string {
  return process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || "admin@sharedsoundz.com";
}
