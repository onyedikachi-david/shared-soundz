import { eq, lte, or, sql } from "drizzle-orm";
import { rateLimits, type SharedSoundzDb } from "@shared-soundz/db";

/** Counts attempts in the database, so the limit also holds when several servers share the work. */
export function createRateLimiter(
  db: SharedSoundzDb,
  options: { name: string; max: number; windowMs: number },
) {
  const keyOf = (key: string) => `${options.name}|${key}`;

  return {
    /** Counts one attempt. Returns 0 when allowed, or the seconds until the next one is. */
    async take(key: string): Promise<number> {
      const now = Date.now();
      const expired = sql`${rateLimits.resetAt} <= ${now}`;
      // A single statement, so attempts made at the same moment are all counted
      const [row] = await db
        .insert(rateLimits)
        .values({ key: keyOf(key), hits: 1, resetAt: now + options.windowMs })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            hits: sql`CASE WHEN ${expired} THEN 1 ELSE ${rateLimits.hits} + 1 END`,
            resetAt: sql`CASE WHEN ${expired} THEN ${now + options.windowMs} ELSE ${rateLimits.resetAt} END`,
          },
        })
        .returning();
      if (!row || row.hits <= options.max) return 0;
      return Math.max(1, Math.ceil((row.resetAt - now) / 1000));
    },
    async reset(key: string): Promise<void> {
      await db
        .delete(rateLimits)
        .where(or(eq(rateLimits.key, keyOf(key)), lte(rateLimits.resetAt, Date.now())));
    },
  };
}

/**
 * X-Forwarded-For is only believed when a trusted proxy sits in front, and then only its
 * last entry (the one that proxy appended); earlier entries are supplied by the client.
 */
export function resolveClientIp(
  forwardedFor: string | null,
  socketAddress: string | undefined,
  trustProxy: boolean,
): string {
  const last = trustProxy ? forwardedFor?.split(",").pop()?.trim() : undefined;
  return last || socketAddress || "unknown";
}
