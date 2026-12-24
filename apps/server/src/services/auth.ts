import { eq } from "drizzle-orm";
import { sessions, users, type SharedSoundzDb } from "@shared-soundz/db";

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
}

export async function createSession(
  db: SharedSoundzDb,
  userId: string,
): Promise<{ token: string; expiresAt: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Buffer.from(bytes).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
  await db.insert(sessions).values({
    token,
    userId,
    expiresAt: expires.toISOString(),
    createdAt: now.toISOString(),
  });
  return { token, expiresAt: expires.toISOString() };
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
