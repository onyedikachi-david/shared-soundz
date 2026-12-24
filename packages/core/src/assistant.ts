import { formatMoney, SHIPPING_ZONES } from "./domain.ts";

export interface KnowledgeProgramme {
  instrument: string;
  tier: string;
  title: string;
  overview: string;
  duration: string;
  lessonFrequency: string;
  classFormat: string;
  feeNgn: number;
  feeUsd: number;
}

export interface KnowledgeProduct {
  name: string;
  category: string;
  priceNgn: number;
  priceUsd: number;
  stock: number;
}

export interface KnowledgeFaq {
  question: string;
  answer: string;
  category: string;
}

export interface KnowledgeSettings {
  businessEmail: string;
  whatsappNumber: string;
  location: string;
  shippingPolicy: string;
  paymentInfo: string;
  careersSummary: string;
}

export interface AssistantKnowledgeBase {
  programmes: KnowledgeProgramme[];
  products: KnowledgeProduct[];
  faqs: KnowledgeFaq[];
  settings: KnowledgeSettings;
}

export interface AssistantReply {
  answer: string;
  suggestedLinks: Array<{ label: string; to: string }>;
  grounded: boolean;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

/**
 * Grounded deterministic assistant that strictly uses administrator-approved
 * database records (programmes, fees, store catalog, FAQs, and settings).
 * Never invents prices, policies, or programme details.
 */
export function answerFromKnowledgeBase(
  query: string,
  kb: AssistantKnowledgeBase,
): AssistantReply {
  const q = query.toLowerCase().trim();
  const tokens = tokenize(q);

  // 1. Check FAQs for a strong direct match
  let bestFaq: { faq: KnowledgeFaq; score: number } | null = null;
  for (const faq of kb.faqs) {
    const faqTokens = new Set(tokenize(`${faq.question} ${faq.category}`));
    let overlap = 0;
    for (const t of tokens) {
      if (faqTokens.has(t)) overlap++;
    }
    const score = tokens.length > 0 ? overlap / Math.max(2, tokens.length) : 0;
    if (score >= 0.45 && (!bestFaq || score > bestFaq.score)) {
      bestFaq = { faq, score };
    }
  }

  if (bestFaq && bestFaq.score >= 0.6) {
    return {
      answer: bestFaq.faq.answer,
      suggestedLinks: [
        { label: "View All FAQs", to: "/contact#faqs" },
        { label: "Contact Us", to: "/contact" },
      ],
      grounded: true,
    };
  }

  // 2. Lessons / Academy / Piano / Violin / Fees / Programmes
  if (
    /\b(piano|violin|lesson|academy|programme|program|beginner|intermediate|premium|tuition|fee|price|cost|course|register|enroll|enrol)\b/.test(
      q,
    ) &&
    !/\b(buy|shop|store|guitar|stand|pedal|bow|string|keyboard|acoustic)\b/.test(q)
  ) {
    const wantsPiano = /\bpiano\b/.test(q);
    const wantsViolin = /\bviolin\b/.test(q);
    const wantsTier = /\b(beginner|intermediate|premium)\b/.exec(q)?.[1];

    let matching = kb.programmes;
    if (wantsPiano && !wantsViolin) {
      matching = matching.filter((p) => p.instrument === "piano");
    } else if (wantsViolin && !wantsPiano) {
      matching = matching.filter((p) => p.instrument === "violin");
    }
    if (wantsTier) {
      matching = matching.filter((p) => p.tier === wantsTier);
    }

    if (matching.length > 0) {
      const lines = matching.map(
        (p) =>
          `• **${p.title}** (${p.duration}, ${p.lessonFrequency}, ${p.classFormat}): ${formatMoney(p.feeNgn, "NGN")} / ${formatMoney(p.feeUsd, "USD")}`,
      );
      return {
        answer: `Here are our current approved Online Music Academy programmes:\n\n${lines.join("\n")}\n\nTo enrol, choose your instrument and programme, complete the registration form with your time zone and preferred schedule, and confirm payment securely online in NGN or USD.`,
        suggestedLinks: [
          { label: "Explore Online Academy", to: "/academy" },
          { label: "Register for Lessons", to: "/academy/register" },
        ],
        grounded: true,
      };
    }
  }

  // 3. Payment procedures
  if (/\b(pay|payment|bachs|card|bank|transfer|checkout|diaspora|naira|usd|dollar|currency|confirm)\b/.test(q)) {
    return {
      answer: `${kb.settings.paymentInfo}\n\nNote: Every registration or order receives a unique transaction reference, and enrolments are only confirmed once payment is verified.`,
      suggestedLinks: [
        { label: "Register for Lessons", to: "/academy/register" },
        { label: "Browse Music Store", to: "/store" },
      ],
      grounded: true,
    };
  }

  // 4. Music Store / Instruments / Shipping
  if (
    /\b(store|shop|instrument|buy|keyboard|digital piano|acoustic|guitar|stand|pedal|bow|string|accessory|accessories|deliver|shipping|stock)\b/.test(
      q,
    )
  ) {
    const matchedProducts = kb.products.filter((p) => {
      const hay = `${p.name} ${p.category}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    });

    const list = (matchedProducts.length > 0 ? matchedProducts : kb.products).slice(0, 5);
    const prodLines = list.map(
      (p) =>
        `• **${p.name}** — ${formatMoney(p.priceNgn, "NGN")} / ${formatMoney(p.priceUsd, "USD")} (${p.stock > 0 ? `${p.stock} in stock` : "Currently out of stock"})`,
    );

    const shipSummary = SHIPPING_ZONES.map(
      (z) => `${z.label}: ${z.feeNgn === 0 ? "Free" : `${formatMoney(z.feeNgn, "NGN")} / ${formatMoney(z.feeUsd, "USD")}`} (${z.eta})`,
    ).join(" | ");

    return {
      answer: `Here are instruments currently listed in the Shared Soundz Music Store:\n\n${prodLines.join("\n")}\n\n**Delivery options:** ${shipSummary}\n\n${kb.settings.shippingPolicy}`,
      suggestedLinks: [
        { label: "Shop Musical Instruments", to: "/store" },
        { label: "View Cart & Checkout", to: "/store/cart" },
      ],
      grounded: true,
    };
  }

  // 5. Careers / Teaching Team
  if (/\b(teach|teacher|educator|career|job|apply|cv|resume|recruit|hire|join)\b/.test(q)) {
    return {
      answer: `${kb.settings.careersSummary}\n\nYou can submit your qualifications, certifications, biography, CV (PDF/DOCX), and an optional demonstration video link directly on our Careers page. Every applicant receives an automated acknowledgement.`,
      suggestedLinks: [
        { label: "Become a Teacher", to: "/careers" },
      ],
      grounded: true,
    };
  }

  // 6. Contact / WhatsApp / Location
  if (/\b(contact|email|whatsapp|phone|location|address|lagos|nigeria|support|help|talk|human)\b/.test(q)) {
    return {
      answer: `You can reach Shared Soundz Musical Consult directly:\n\n• **Email:** ${kb.settings.businessEmail}\n• **WhatsApp:** ${kb.settings.whatsappNumber}\n• **Coverage:** ${kb.settings.location}\n\nOr send us a message through our Contact page and our team will respond promptly.`,
      suggestedLinks: [
        { label: "Contact Us", to: "/contact" },
      ],
      grounded: true,
    };
  }

  // 7. Weak FAQ match fallback
  if (bestFaq) {
    return {
      answer: bestFaq.faq.answer,
      suggestedLinks: [
        { label: "Contact Us", to: "/contact" },
      ],
      grounded: true,
    };
  }

  // 8. Honest fallback — never invent details
  return {
    answer: `I only share verified details approved by Shared Soundz Musical Consult, and I don't have a specific published answer for that question yet.\n\nPlease reach our team directly at **${kb.settings.businessEmail}** or on WhatsApp (**${kb.settings.whatsappNumber}**), or explore our Academy, Music Store, and Careers sections below.`,
    suggestedLinks: [
      { label: "Online Music Academy", to: "/academy" },
      { label: "Music Store", to: "/store" },
      { label: "Become a Teacher", to: "/careers" },
      { label: "Contact Us", to: "/contact" },
    ],
    grounded: false,
  };
}
