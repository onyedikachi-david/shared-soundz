import type { Currency, PaymentProvider } from "@shared-soundz/core";

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  country: string;
  timezone: string;
  emailVerified: boolean;
}

export interface ProgrammeDto {
  id: string;
  slug: string;
  instrument: string;
  tier: string;
  title: string;
  overview: string;
  learningObjectives: string[];
  duration: string;
  lessonFrequency: string;
  classFormat: string;
  benefits: string[];
  requirements: string[];
  feeNgn: number;
  feeUsd: number;
  active: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface ProductDto {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  specifications: Record<string, string>;
  images: string[];
  priceNgn: number;
  priceUsd: number;
  stock: number;
  featured: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FaqDto {
  id: string;
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
  active: boolean;
}

export interface FacultyDto {
  id: string;
  fullName: string;
  country: string;
  instrumentSpecialisation: string;
  qualifications: string;
  biography: string;
  instruments: string[];
  photoUrl: string;
  portfolioUrl: string;
  bookable: boolean;
  rating: number | null;
  reviews: number;
}

/** A teacher who can take a course, with the weekly "day-hour" slots they have left. */
export interface TeacherOptionDto {
  id: string;
  open: string[];
  reviews: Array<{ rating: number; comment: string; name: string }>;
}

export interface ShippingZoneDto {
  id: string;
  label: string;
  eta: string;
  feeNgn: number;
  feeUsd: number;
  description: string;
}

export interface BootstrapDto {
  /** A copy for trying things out: sample people, and no real payments. */
  testSite: boolean;
  settings: Record<string, string>;
  programmes: ProgrammeDto[];
  products: ProductDto[];
  categories: Array<{ slug: string; label: string }>;
  shippingZones: ShippingZoneDto[];
  faqs: FaqDto[];
  faculty: FacultyDto[];
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    ...init,
    headers:
      init?.body instanceof FormData
        ? init.headers
        : {
            "content-type": "application/json",
            ...(init?.headers ?? {}),
          },
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export interface PaymentInitResponse {
  mode: "live" | "sandbox";
  provider: PaymentProvider;
  reference: string;
  checkoutId: string | null;
  checkoutUrl: string | null;
  expiresAt: string | null;
}

export interface PaymentVerifyResponse {
  ok: boolean;
  status: "paid" | "pending" | "failed";
  reference: string;
  gatewayReference?: string;
  kind?: "registration" | "order";
  amount?: number;
  currency?: Currency;
  alreadyVerified?: boolean;
  error?: string;
  details?: {
    email?: string;
    programmeTitle?: string;
    teacherName?: string;
    preferredDays?: string;
    preferredTime?: string;
    timezone?: string;
    shippingLabel?: string;
    shippingEta?: string;
  };
}

export interface RegistrationResponse {
  registrationId: string;
  reference: string;
  programmeTitle: string;
  currency: Currency;
  amount: number;
  paymentStatus: string;
  enrolmentStatus: string;
  payment: PaymentInitResponse;
}

export interface OrderResponse {
  orderId: string;
  reference: string;
  currency: Currency;
  subtotal: number;
  shippingFee: number;
  total: number;
  paymentStatus: string;
  orderStatus: string;
  payment: PaymentInitResponse;
}
