export const BRAND = {
  name: "Shared Soundz Musical Consult",
  shortName: "Shared Soundz",
  tagline: "Enriching lives with soundz",
  defaultEmail: "hello@sharedsoundz.com",
  defaultWhatsApp: "+2348012345678",
  defaultLocation: "Lagos, Nigeria — Serving Nigeria & Global Diaspora",
} as const;

export const INSTRUMENTS = ["piano", "violin"] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

export const PROGRAMME_TIERS = ["beginner", "intermediate", "premium"] as const;
export type ProgrammeTier = (typeof PROGRAMME_TIERS)[number];

export const CURRENCIES = ["NGN", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const PAYMENT_PROVIDERS = ["bachs"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = ["pending", "paid", "failed", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ENROLMENT_STATUSES = [
  "awaiting_payment",
  "confirmed",
  "active",
  "completed",
  "cancelled",
] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export const ORDER_STATUSES = [
  "awaiting_payment",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const APPLICATION_STATUSES = [
  "submitted",
  "under_review",
  "shortlisted",
  "interview_scheduled",
  "approved",
  "rejected",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const PRODUCT_CATEGORIES = [
  { slug: "digital-pianos", label: "Digital Pianos & Keyboards" },
  { slug: "acoustic-pianos", label: "Acoustic Pianos" },
  { slug: "violins", label: "Violins" },
  { slug: "guitars", label: "Guitars" },
  { slug: "music-accessories", label: "Music Accessories" },
  { slug: "music-stands", label: "Music Stands" },
  { slug: "piano-stands-pedals", label: "Piano Stands & Pedals" },
  { slug: "violin-bows-strings", label: "Violin Bows & Strings" },
  { slug: "other-equipment", label: "Other Musical Equipment" },
] as const;

export type ProductCategorySlug = (typeof PRODUCT_CATEGORIES)[number]["slug"];

export const SHIPPING_ZONES = [
  {
    id: "lagos",
    label: "Lagos Metropolitan Delivery",
    eta: "1–3 business days",
    feeNgn: 15000,
    feeUsd: 12,
    description: "Direct courier or white-glove van delivery within Lagos State.",
  },
  {
    id: "nigeria",
    label: "Nationwide Nigeria Delivery",
    eta: "3–6 business days",
    feeNgn: 30000,
    feeUsd: 24,
    description: "Insured interstate logistics to Abuja, Port Harcourt, Ibadan, Enugu, Kano, and all 36 states.",
  },
  {
    id: "international",
    label: "International / Diaspora Express",
    eta: "5–10 business days",
    feeNgn: 145000,
    feeUsd: 95,
    description: "DHL Express tracked air shipping to the UK, US, Canada, Europe, and worldwide.",
  },
  {
    id: "pickup",
    label: "Lagos Studio Pickup",
    eta: "Ready within 24 hours",
    feeNgn: 0,
    feeUsd: 0,
    description: "Inspect and collect your instrument directly from our Lagos studio.",
  },
] as const;

export type ShippingZoneId = (typeof SHIPPING_ZONES)[number]["id"];

export function getShippingZone(id: string) {
  return SHIPPING_ZONES.find((z) => z.id === id) ?? SHIPPING_ZONES[0];
}

export function formatMoney(amount: number, currency: Currency): string {
  if (currency === "USD") {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  }
  return `₦${new Intl.NumberFormat("en-NG", {
    maximumFractionDigits: 0,
  }).format(amount)}`;
}

export function generatePaymentReference(prefix: "ACAD" | "STOR" | "PAY"): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `SSMC-${prefix}-${ts}-${rand}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Reads weeks, lessons per week and lesson length out of a programme's wording. */
export function parseProgrammeSchedule(duration: string, lessonFrequency: string) {
  const weeksMatch = duration.match(/(\d+)\s*week/i);
  const perWeekMatch = lessonFrequency.match(/(\d+)\s*(?:session|lesson|class)/i);
  const minsMatch = lessonFrequency.match(/(\d+)\s*min/i);

  const weeks = weeksMatch ? Math.min(24, Math.max(4, Number(weeksMatch[1]))) : 12;
  const sessionsPerWeek = perWeekMatch ? Math.min(5, Math.max(1, Number(perWeekMatch[1]))) : 2;
  const allottedMinutes = minsMatch ? Math.min(120, Math.max(30, Number(minsMatch[1]))) : 45;

  return {
    weeks,
    sessionsPerWeek,
    allottedMinutes,
    totalSessions: weeks * sessionsPerWeek,
  };
}

/** Hours of the day a lesson can start, 6am to 10pm. */
export const FIRST_LESSON_HOUR = 6;
export const LAST_LESSON_HOUR = 22;

/** The school's share of a course until the admin sets another. */
export const DEFAULT_PLATFORM_PERCENT = 20;

/** Reads a stored percentage, falling back when it was never set or makes no sense. */
export function platformPercentFrom(raw: string | undefined): number {
  const n = Number(raw);
  return raw?.trim() && Number.isInteger(n) && n >= 0 && n <= 90 ? n : DEFAULT_PLATFORM_PERCENT;
}

/** "2026-11" as "November 2026". */
export const monthName = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
