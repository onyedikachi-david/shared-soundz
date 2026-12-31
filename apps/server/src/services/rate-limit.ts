/** Small in-memory limiter. State is per process, which matches the single-instance SQLite deployment. */
export function createRateLimiter(options: { max: number; windowMs: number }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  const current = (key: string) => {
    const bucket = buckets.get(key);
    if (bucket && bucket.resetAt <= Date.now()) {
      buckets.delete(key);
      return undefined;
    }
    return bucket;
  };

  return {
    /** Seconds until the key may try again, or 0 when it is not blocked. */
    retryAfter(key: string): number {
      const bucket = current(key);
      if (!bucket || bucket.count < options.max) return 0;
      return Math.max(1, Math.ceil((bucket.resetAt - Date.now()) / 1000));
    },
    hit(key: string): void {
      const bucket = current(key);
      if (bucket) {
        bucket.count += 1;
        return;
      }
      if (buckets.size >= 10_000) {
        for (const k of [...buckets.keys()]) current(k);
      }
      buckets.set(key, { count: 1, resetAt: Date.now() + options.windowMs });
    },
    reset(key: string): void {
      buckets.delete(key);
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
