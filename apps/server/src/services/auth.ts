import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { emailVerifications, sessions, users, type SharedSoundzDb } from "@shared-soundz/db";

export const SESSION_COOKIE_NAME = "ssmc_session";
const SESSION_TTL_DAYS = 14;

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  country: string;
  timezone: string;
  emailVerified: boolean;
}

/**
 * Signs a user in, unless their password is no longer the one that was checked. Checking and
 * saving in one statement keeps an old password from getting in while it is being changed.
 */
export async function createSession(
  db: SharedSoundzDb,
  userId: string,
  checkedPasswordHash: string,
): Promise<{ token: string; expiresAt: string } | null> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Buffer.from(bytes).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
  const saved = await db
    .insert(sessions)
    .select(
      db
        .select({
          token: sql<string>`${token}`.as("token"),
          userId: users.id,
          expiresAt: sql<string>`${expires.toISOString()}`.as("expires_at"),
          createdAt: sql<string>`${now.toISOString()}`.as("created_at"),
        })
        .from(users)
        .where(and(eq(users.id, userId), eq(users.passwordHash, checkedPasswordHash))),
    )
    .returning({ token: sessions.token });
  return saved.length > 0 ? { token, expiresAt: expires.toISOString() } : null;
}

export async function getSessionUser(
  db: SharedSoundzDb,
  token: string | undefined,
): Promise<SessionUser | null> {
  if (!token) return null;
  const rows = await db
    .select({
      token: sessions.token,
      expiresAt: sessions.expiresAt,
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        phone: users.phone,
        country: users.country,
        timezone: users.timezone,
        emailVerified: users.emailVerified,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.token, token))
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  if (new Date(row.expiresAt).getTime() <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.token, token));
    return null;
  }
  return row.user;
}

export async function deleteSession(db: SharedSoundzDb, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.delete(sessions).where(eq(sessions.token, token));
}

/**
 * Guest checkouts are matched to an account by email address, so that match only
 * counts once the account holder has proved they control the address.
 */
export function ownsRecord(
  user: SessionUser,
  record: { userId: string | null; email: string },
): boolean {
  return record.userId === user.id || (user.emailVerified && record.email === user.email);
}

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function createEmailVerification(
  db: SharedSoundzDb,
  userId: string,
): Promise<string> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  await db.insert(emailVerifications).values({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
  });
  return token;
}

/**
 * The token only works for the signed-in account it was issued to. Otherwise someone could
 * register another person's address and have that person's click verify it for them.
 */
export async function confirmEmailVerification(
  db: SharedSoundzDb,
  userId: string,
  token: string,
): Promise<"confirmed" | "invalid" | "other-account"> {
  const [row] = await db
    .select()
    .from(emailVerifications)
    .where(eq(emailVerifications.tokenHash, hashToken(token)))
    .limit(1);
  if (row && row.userId !== userId) return "other-account";
  if (!row || Date.parse(row.expiresAt) <= Date.now()) return "invalid";
  await db.update(users).set({ emailVerified: true }).where(eq(users.id, userId));
  await db.delete(emailVerifications).where(eq(emailVerifications.userId, userId));
  return "confirmed";
}
