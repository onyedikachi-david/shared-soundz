type Env = Record<string, string | undefined>;

const isTrue = (value: string | undefined) => value?.trim().toLowerCase() === "true";

/** Checks production settings that would otherwise fail silently for customers. */
export function checkProductionConfig(env: Env): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Cloud Run sets K_SERVICE and Render sets RENDER. Both discard the disk when the server restarts.
  if ((env.K_SERVICE || env.RENDER) && !env.TURSO_DATABASE_URL?.trim() && !isTrue(env.ALLOW_EPHEMERAL_DATA)) {
    errors.push(
      "This host erases its disk on restart, so bookings and uploads would be lost. Set TURSO_DATABASE_URL and " +
        "TURSO_AUTH_TOKEN to use a hosted database (see README), or set ALLOW_EPHEMERAL_DATA=true if you attached " +
        "a persistent disk or only need a throwaway demo.",
    );
  }
  if (env.VERCEL && !env.TURSO_DATABASE_URL?.trim()) {
    errors.push(
      "TURSO_DATABASE_URL is not set. Vercel keeps no files between requests, so the site needs a hosted " +
        "database: add Turso from the Vercel Marketplace and connect it to this project.",
    );
  }
  if (!env.BACHS_API_KEY?.trim()) {
    warnings.push(
      isTrue(env.ALLOW_SANDBOX_PAYMENTS)
        ? "ALLOW_SANDBOX_PAYMENTS is on: anyone can complete checkout without paying."
        : "BACHS_API_KEY is not set: checkout is disabled.",
    );
  } else if (!env.BACHS_API_KEY.trim().startsWith("sk_live_")) {
    warnings.push(
      isTrue(env.ALLOW_SANDBOX_PAYMENTS)
        ? "BACHS_API_KEY is a test key: no real money will be collected."
        : "BACHS_API_KEY is not a live key: checkout is disabled.",
    );
  }
  if (!env.APP_URL?.trim() || env.APP_URL.includes("localhost")) {
    warnings.push("APP_URL is not your public address: payment and email links will point to localhost.");
  }
  const smtp = env.SMTP_HOST?.trim() && env.SMTP_USER?.trim() && env.SMTP_PASS?.trim();
  if (!smtp && !env.BREVO_API_KEY?.trim()) {
    warnings.push("Email is not configured: receipts and email verification will not be delivered.");
  }
  return { errors, warnings };
}
