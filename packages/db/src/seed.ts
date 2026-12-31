import { count, eq } from "drizzle-orm";
import { createDatabase, type SharedSoundzDb } from "./client.ts";
import {
  faqs,
  products,
  programmes,
  sessions,
  siteSettings,
  teachers,
  users,
} from "./schema.ts";

const DEFAULT_ADMIN_EMAIL = "admin@sharedsoundz.com";
const DEFAULT_ADMIN_PASSWORD = "SoundzAdmin2026!";
const DEMO_STUDENT_EMAIL = "student@sharedsoundz.com";
const DEMO_STUDENT_PASSWORD = "Student2026!";

/** Not a valid hash, so no password can ever match it. */
export const LOCKED_PASSWORD_HASH = "!locked";

export interface SeedOptions {
  /** Never leave an account usable with a password published in this repository. */
  production?: boolean;
  /** First admin password in production. Ignored once the admin has a private password. */
  adminPassword?: string;
}

const hashPassword = (password: string) =>
  Bun.password.hash(password, { algorithm: "argon2id" });

async function productionAdminHash(adminPassword: string | undefined): Promise<string> {
  const password = adminPassword?.trim() ?? "";
  if (password.length >= 12 && password !== DEFAULT_ADMIN_PASSWORD) return hashPassword(password);
  console.warn(
    `[security] ${DEFAULT_ADMIN_EMAIL} is locked. Set ADMIN_PASSWORD (at least 12 characters, not the documented default) and restart to enable it.`,
  );
  return LOCKED_PASSWORD_HASH;
}

/** Replaces published default passwords on databases that were created before this check existed. */
async function secureDefaultAccounts(db: SharedSoundzDb, adminPassword: string | undefined) {
  for (const [email, defaultPassword] of [
    [DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD],
    [DEMO_STUDENT_EMAIL, DEMO_STUDENT_PASSWORD],
  ] as const) {
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) continue;
    const locked = user.passwordHash === LOCKED_PASSWORD_HASH;
    if (!locked && !(await Bun.password.verify(defaultPassword, user.passwordHash))) continue;

    const passwordHash =
      email === DEFAULT_ADMIN_EMAIL
        ? await productionAdminHash(adminPassword)
        : LOCKED_PASSWORD_HASH;
    await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await db.delete(sessions).where(eq(sessions.userId, user.id));
  }
}

export async function seedDatabase(db: SharedSoundzDb, options: SeedOptions = {}) {
  const now = new Date().toISOString();

  // 1. Seed the admin account (plus a demo student outside production) if no users exist
  const [userRow] = await db.select({ value: count() }).from(users);
  if ((userRow?.value ?? 0) === 0) {
    await db.insert(users).values({
      id: "usr_admin_01",
      name: "Shared Soundz Administrator",
      email: DEFAULT_ADMIN_EMAIL,
      passwordHash: options.production
        ? await productionAdminHash(options.adminPassword)
        : await hashPassword(DEFAULT_ADMIN_PASSWORD),
      role: "admin",
      phone: "+234 801 234 5678",
      country: "Nigeria",
      timezone: "Africa/Lagos",
      emailVerified: true,
      createdAt: now,
    });
    if (!options.production) {
      await db.insert(users).values({
        id: "usr_student_01",
        name: "Adaeze Okafor",
        email: DEMO_STUDENT_EMAIL,
        passwordHash: await hashPassword(DEMO_STUDENT_PASSWORD),
        role: "student",
        phone: "+44 7700 900123",
        country: "United Kingdom",
        timezone: "Europe/London",
        emailVerified: true,
        createdAt: now,
      });
    }
  } else if (options.production) {
    await secureDefaultAccounts(db, options.adminPassword);
  }

  // 2. Seed Online Music Academy Programmes (Piano & Violin × Beginner, Intermediate, Premium)
  const [progRow] = await db.select({ value: count() }).from(programmes);
  if ((progRow?.value ?? 0) === 0) {
    await db.insert(programmes).values([
      {
        id: "prog_piano_beginner",
        slug: "piano-beginner",
        instrument: "piano",
        tier: "beginner",
        title: "Online Piano — Beginner Programme",
        overview:
          "Built for absolute beginners and returning learners with little or no prior piano experience. Develop healthy posture, keyboard geography, rhythmic fluency, and confident two-hand coordination from day one.",
        learningObjectives: JSON.stringify([
          "Master hand posture, finger independence, and keyboard orientation",
          "Read treble and bass clef notation with steady rhythmic pulse",
          "Play foundational major/minor scales, primary chords, and 6 complete pieces",
          "Build an effective 20-minute daily practice routine",
        ]),
        duration: "12 Weeks (1 Term)",
        lessonFrequency: "2 sessions per week (45 mins each)",
        classFormat: "Live 1-on-1 online video lessons (Zoom / Google Meet)",
        benefits: JSON.stringify([
          "Personalised weekly practice notes & sheet music PDFs",
          "Flexible scheduling across Nigerian (WAT) and Diaspora time zones",
          "End-of-term virtual recital performance & progress report",
          "Direct WhatsApp practice check-ins between sessions",
        ]),
        requirements: JSON.stringify([
          "61-key or 88-key touch-sensitive keyboard or acoustic piano",
          "Stable internet connection with laptop, tablet, or smartphone",
          "Overhead or side-angle camera placement showing the keys",
        ]),
        feeNgn: 85000,
        feeUsd: 95,
        active: true,
        sortOrder: 1,
        updatedAt: now,
      },
      {
        id: "prog_piano_intermediate",
        slug: "piano-intermediate",
        instrument: "piano",
        tier: "intermediate",
        title: "Online Piano — Intermediate Programme",
        overview:
          "Designed for students with foundational skills ready to deepen harmonic understanding, sight-reading speed, expressive pedalling, and stylistic versatility across classical, gospel, and contemporary repertoire.",
        learningObjectives: JSON.stringify([
          "Perform all major and harmonic minor scales, arpeggios, and inversions",
          "Master sustain pedal control, phrasing, and dynamic shading",
          "Sight-read Grade 3–5 pieces and accompany melodies by ear",
          "Prepare for ABRSM, MUSON, or Trinity graded examinations",
        ]),
        duration: "12 Weeks (1 Term)",
        lessonFrequency: "2 sessions per week (60 mins each)",
        classFormat: "Live 1-on-1 online video lessons + ear-training drills",
        benefits: JSON.stringify([
          "Structured exam preparation (ABRSM / MUSON / Trinity)",
          "Custom chord voicing and contemporary accompaniment toolkit",
          "Bi-weekly video feedback on recorded practice passages",
          "Mid-term and end-of-term technical assessment",
        ]),
        requirements: JSON.stringify([
          "88-key weighted digital piano or tuned acoustic piano with sustain pedal",
          "Foundational ability to read basic staff notation or chord charts",
          "Dedicated 30–45 minutes of daily practice",
        ]),
        feeNgn: 135000,
        feeUsd: 150,
        active: true,
        sortOrder: 2,
        updatedAt: now,
      },
      {
        id: "prog_piano_premium",
        slug: "piano-premium",
        instrument: "piano",
        tier: "premium",
        title: "Online Piano — Premium Conservatory Programme",
        overview:
          "An intensive, bespoke mentorship programme pairing dedicated learners with our senior concert educators for rapid artistic growth, repertoire mastery, and performance coaching.",
        learningObjectives: JSON.stringify([
          "Build concert-ready repertoire tailored to personal or exam goals",
          "Refine advanced articulation, polyphony, improvisation, and arrangement",
          "Develop stage presence and performance anxiety resilience",
          "Integrate applied music theory, harmony, and score analysis",
        ]),
        duration: "12 Weeks (1 Term)",
        lessonFrequency: "3 sessions per week (60 mins each) + monthly masterclass",
        classFormat: "Priority 1-on-1 senior mentorship + recorded lesson archive",
        benefits: JSON.stringify([
          "Senior faculty assignment with priority calendar rescheduling",
          "Full HD session recordings for review after every lesson",
          "Dedicated music theory & aural coaching included",
          "10% discount on Shared Soundz Music Store instruments & accessories",
        ]),
        requirements: JSON.stringify([
          "88-key weighted digital or acoustic piano",
          "USB microphone or clear dual-angle setup (guidance provided)",
          "Commitment to structured weekly musical milestones",
        ]),
        feeNgn: 220000,
        feeUsd: 245,
        active: true,
        sortOrder: 3,
        updatedAt: now,
      },
      {
        id: "prog_violin_beginner",
        slug: "violin-beginner",
        instrument: "violin",
        tier: "beginner",
        title: "Online Violin — Beginner Programme",
        overview:
          "A warm, patient foundation for new violinists of all ages. Learn proper instrument hold, relaxed bow grip, pure open-string tone production, and accurate first-position intonation.",
        learningObjectives: JSON.stringify([
          "Establish tension-free violin hold, shoulder rest setup, and bow balance",
          "Produce clear, resonant tone across all four strings",
          "Master first-position finger patterns and rhythmic bow strokes",
          "Perform beginner folk, classical, and praise melodies with accompaniment",
        ]),
        duration: "12 Weeks (1 Term)",
        lessonFrequency: "2 sessions per week (45 mins each)",
        classFormat: "Live 1-on-1 online video lessons with guided tuning support",
        benefits: JSON.stringify([
          "Step-by-step violin sizing & tuning orientation before Week 1",
          "Printable fingerboard charts and backing tracks for home practice",
          "Time-zone friendly slots for Nigeria, UK, US, Canada & Europe",
          "End-of-term virtual showcase & certificate of completion",
        ]),
        requirements: JSON.stringify([
          "Properly sized violin outfit (4/4 for adults; 1/4–3/4 for children), bow, rosin & shoulder rest",
          "Clip-on chromatic tuner or free tuning app",
          "Well-lit practice space with full upper-body camera view",
        ]),
        feeNgn: 90000,
        feeUsd: 100,
        active: true,
        sortOrder: 4,
        updatedAt: now,
      },
      {
        id: "prog_violin_intermediate",
        slug: "violin-intermediate",
        instrument: "violin",
        tier: "intermediate",
        title: "Online Violin — Intermediate Programme",
        overview:
          "Elevate your tone, shifting, vibrato, and bow artistry. Ideal for violinists comfortable in first position who want to unlock higher positions, orchestral excerpts, and graded exams.",
        learningObjectives: JSON.stringify([
          "Develop smooth shifting into 2nd and 3rd positions with clean intonation",
          "Cultivate expressive arm/wrist vibrato and varied bow articulations (spiccato, martelé, legato)",
          "Strengthen sight-reading and ensemble phrasing",
          "Prepare Grade 3–5 repertoire for ABRSM or Trinity examinations",
        ]),
        duration: "12 Weeks (1 Term)",
        lessonFrequency: "2 sessions per week (60 mins each)",
        classFormat: "Live 1-on-1 online video lessons + technique clinic",
        benefits: JSON.stringify([
          "Curated etude progression (Wohlfahrt, Kayser, Mazas)",
          "Play-along piano accompaniment tracks for every piece",
          "Detailed bow-hand and intonation diagnostics each week",
          "Mock exam evaluation with written examiner-style feedback",
        ]),
        requirements: JSON.stringify([
          "Student or intermediate acoustic violin with quality synthetic-core strings",
          "Basic fluency in first position and treble clef reading",
          "Metronome and music stand",
        ]),
        feeNgn: 145000,
        feeUsd: 160,
        active: true,
        sortOrder: 5,
        updatedAt: now,
      },
      {
        id: "prog_violin_premium",
        slug: "violin-premium",
        instrument: "violin",
        tier: "premium",
        title: "Online Violin — Premium Conservatory Programme",
        overview:
          "Tailored one-on-one artistry coaching for ambitious violinists preparing for auditions, recitals, advanced diplomas, or solo worship and session leadership.",
        learningObjectives: JSON.stringify([
          "Master upper positions, double stops, and expressive solo tone colours",
          "Prepare full recital or audition programmes with stylistic authenticity",
          "Integrate sight-transposition, ear-led improvisation, and bowing design",
          "Build sustainable physical endurance and confident stage projection",
        ]),
        duration: "12 Weeks (1 Term)",
        lessonFrequency: "3 sessions per week (60 mins each) + monthly masterclass",
        classFormat: "Priority 1-on-1 senior concert-violinist mentorship",
        benefits: JSON.stringify([
          "Senior faculty coaching with priority schedule flexibility",
          "Session video recordings and annotated PDF bowings/fingerings",
          "Dedicated audition or competition preparation track",
          "10% discount on violins, bows, strings, and accessories in our store",
        ]),
        requirements: JSON.stringify([
          "Intermediate or conservatory-grade violin and Pernambuco/carbon bow",
          "Dedicated 45–60 minutes of daily practice",
          "Quiet practice environment with stable broadband",
        ]),
        feeNgn: 235000,
        feeUsd: 260,
        active: true,
        sortOrder: 6,
        updatedAt: now,
      },
    ]);
  }

  // 3. Seed Music Store Products across categories
  const [prodRow] = await db.select({ value: count() }).from(products);
  if ((prodRow?.value ?? 0) === 0) {
    await db.insert(products).values([
      {
        id: "prod_yamaha_p225",
        slug: "yamaha-p225-88-key-digital-piano",
        name: "Yamaha P-225 88-Key Weighted Digital Piano",
        category: "digital-pianos",
        description:
          "Compact, stage-ready 88-key GHC weighted digital piano featuring the acclaimed Yamaha CFX concert grand voice, Virtual Resonance Modeling Lite, and USB audio interface for seamless online lessons.",
        specifications: JSON.stringify({
          Keys: "88 Graded Hammer Compact (GHC) weighted keys",
          Polyphony: "192-note maximum",
          Voices: "24 authentic instrument voices (CFX Grand)",
          Connectivity: "USB-to-Host Audio/MIDI, Dual Headphones, Sustain Pedal",
          Weight: "11.5 kg",
          Warranty: "12-Month Shared Soundz Warranty",
        }),
        images: JSON.stringify(["/images/digital-piano.jpg"]),
        priceNgn: 1180000,
        priceUsd: 780,
        stock: 6,
        featured: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_roland_fp10",
        slug: "roland-fp10-digital-piano",
        name: "Roland FP-10 88-Key Entry Conservatory Piano",
        category: "digital-pianos",
        description:
          "Our most recommended starter weighted piano for Beginner and Intermediate Academy students. Features Roland's PHA-4 Standard ivory-feel escapement action and SuperNATURAL Piano engine.",
        specifications: JSON.stringify({
          Keys: "88 PHA-4 Standard with Escapement & Ivory Feel",
          SoundEngine: "Roland SuperNATURAL Piano",
          Bluetooth: "Bluetooth MIDI 4.0",
          Speakers: "Dual 6W integrated stereo speakers",
          Included: "Music rest, AC adapter, DP-2 damper pedal",
        }),
        images: JSON.stringify(["/images/digital-piano.jpg"]),
        priceNgn: 890000,
        priceUsd: 590,
        stock: 9,
        featured: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_kawai_k200",
        slug: "kawai-k200-upright-acoustic-piano",
        name: "Kawai K-200 Ebony Polish Upright Acoustic Piano",
        category: "acoustic-pianos",
        description:
          "Hand-selected solid spruce soundboard upright piano with Millennium III ABS-Carbon action. Pre-voiced and tuned by Shared Soundz technicians prior to white-glove delivery.",
        specifications: JSON.stringify({
          Height: "114 cm",
          Soundboard: "Tapered Solid Spruce",
          Action: "Millennium III Upright Action",
          Finish: "High-Gloss Ebony Polish",
          Included: "Matching padded bench + first home tuning (Lagos)",
        }),
        images: JSON.stringify(["/images/acoustic-piano.jpg"]),
        priceNgn: 6850000,
        priceUsd: 4550,
        stock: 2,
        featured: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_stentor_violin",
        slug: "stentor-conservatoire-4-4-violin-outfit",
        name: "Stentor Conservatoire 4/4 Solid-Wood Violin Outfit",
        category: "violins",
        description:
          "Carved from solid tonewoods with flamed maple back and ebony fittings. Professionally set up with bridge shaping, soundpost check, Brazilwood bow, rosin, and oblong hygrometer case.",
        specifications: JSON.stringify({
          Size: "4/4 Full Size (3/4 and 1/2 available on request)",
          Top: "Hand-carved solid spruce",
          BackAndRibs: "Solid flamed maple",
          Fingerboard: "Genuine ebony",
          OutfitIncludes: "Octagonal bow, lightweight oblong case, rosin",
        }),
        images: JSON.stringify(["/images/violin.jpg"]),
        priceNgn: 385000,
        priceUsd: 260,
        stock: 8,
        featured: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_yamaha_c40_guitar",
        slug: "yamaha-c40ii-classical-nylon-guitar",
        name: "Yamaha C40II Classical Nylon-String Guitar",
        category: "guitars",
        description:
          "Full-size classical guitar celebrated worldwide for warm tone, comfortable neck profile, and dependable tuning stability for beginners and ensemble players.",
        specifications: JSON.stringify({
          Top: "Spruce",
          BackAndSides: "Meranti",
          Neck: "Nato with Rosewood fingerboard",
          ScaleLength: "650 mm",
          Finish: "Natural Gloss",
        }),
        images: JSON.stringify(["/images/guitar.jpg"]),
        priceNgn: 215000,
        priceUsd: 145,
        stock: 11,
        featured: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_orchestral_stand",
        slug: "heavy-duty-orchestral-music-stand",
        name: "ProLine Heavy-Duty Orchestral Music Stand",
        category: "music-stands",
        description:
          "Rock-solid perforated steel desk with smooth friction tilt and tripod stability — holds thick score binders and tablets securely without wobble.",
        specifications: JSON.stringify({
          DeskSize: "48 cm × 34 cm perforated steel",
          HeightRange: "75 cm – 130 cm adjustable",
          Base: "Reinforced folding tripod with rubber feet",
          Weight: "2.8 kg",
        }),
        images: JSON.stringify(["/images/accessories.jpg"]),
        priceNgn: 48000,
        priceUsd: 35,
        stock: 20,
        featured: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_piano_stand_pedal",
        slug: "double-braced-x-stand-and-sustain-pedal-bundle",
        name: "Double-Braced Keyboard Stand & Half-Damper Sustain Pedal Set",
        category: "piano-stands-pedals",
        description:
          "Complete ergonomic setup for digital pianos: locking double-X steel stand paired with a weighted piano-style polarity-switchable sustain pedal.",
        specifications: JSON.stringify({
          LoadCapacity: "60 kg",
          StandType: "Double-braced steel X-frame with 7 height stops",
          Pedal: "Chrome-plated piano-style pedal with polarity switch",
          Compatibility: "Yamaha, Roland, Kawai, Casio, Korg",
        }),
        images: JSON.stringify(["/images/accessories.jpg"]),
        priceNgn: 72000,
        priceUsd: 52,
        stock: 15,
        featured: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_dominant_strings_bow",
        slug: "thomastik-dominant-4-4-strings-carbon-bow-kit",
        name: "Thomastik Dominant 4/4 Violin Strings + Carbon Bow Kit",
        category: "violin-bows-strings",
        description:
          "Warm, gut-like synthetic-core violin strings paired with a balanced woven carbon-fiber bow strung with unbleached Mongolian horsehair.",
        specifications: JSON.stringify({
          Strings: "Thomastik-Infeld Dominant 135B Medium (E, A, D, G)",
          BowStick: "Woven carbon fiber, ebony frog with Parisian eye",
          Weight: "60 g balanced",
          Size: "4/4 Full Size",
        }),
        images: JSON.stringify(["/images/violin.jpg"]),
        priceNgn: 165000,
        priceUsd: 112,
        stock: 12,
        featured: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prod_care_pack",
        slug: "musician-essential-tuner-metronome-rosin-kit",
        name: "Essential Musician Kit: Clip Tuner, Metronome & Dark Rosin",
        category: "music-accessories",
        description:
          "All-in-one practice companion including a rechargeable chromatic clip-on tuner, digital metronome, microfiber polish cloth, and low-dust natural rosin.",
        specifications: JSON.stringify({
          Tuner: "Chromatic, Violin, Guitar, Ukulele modes (USB-C)",
          Metronome: "30–250 BPM with tap tempo",
          Rosin: "Natural low-dust amber rosin in wooden box",
        }),
        images: JSON.stringify(["/images/accessories.jpg"]),
        priceNgn: 34000,
        priceUsd: 26,
        stock: 28,
        featured: false,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  }

  // 4. Seed Approved Faculty Teachers (future-ready for student assignment)
  const [teacherRow] = await db.select({ value: count() }).from(teachers);
  if ((teacherRow?.value ?? 0) === 0) {
    await db.insert(teachers).values([
      {
        id: "tch_01",
        fullName: "Chukwuemeka Nwosu",
        email: "emeka.nwosu@sharedsoundz.com",
        phone: "+234 803 555 0141",
        country: "Nigeria",
        instrumentSpecialisation: "Piano (Classical, Gospel & ABRSM)",
        qualifications: "B.A. Music (UNN), DipABRSM Piano Performance",
        biography:
          "Concert pianist and pedagogue with 11 years of experience preparing Nigerian and UK diaspora learners for recitals and graded exams.",
        active: true,
        createdAt: now,
      },
      {
        id: "tch_02",
        fullName: "Folake Adeyemi",
        email: "folake.adeyemi@sharedsoundz.com",
        phone: "+44 7700 900482",
        country: "United Kingdom",
        instrumentSpecialisation: "Violin (Classical & Contemporary Strings)",
        qualifications: "MMus Violin Performance (RNCM), Grade 8 Trinity",
        biography:
          "Orchestral violinist and dedicated online mentor specialising in healthy bow technique, intonation, and expressive tone for beginners through conservatory level.",
        active: true,
        createdAt: now,
      },
    ]);
  }

  // 5. Seed FAQs
  const [faqRow] = await db.select({ value: count() }).from(faqs);
  if ((faqRow?.value ?? 0) === 0) {
    await db.insert(faqs).values([
      {
        id: "faq_01",
        category: "Academy",
        question: "Do I need prior musical experience to join the Beginner Programme?",
        answer:
          "Not at all. Our Beginner Piano and Beginner Violin programmes start from the very basics—posture, instrument setup, rhythm, and reading music—at a supportive, structured pace.",
        sortOrder: 1,
        active: true,
        updatedAt: now,
      },
      {
        id: "faq_02",
        category: "Academy",
        question: "Can students outside Nigeria (UK, US, Canada, Europe) take lessons?",
        answer:
          "Yes! A large share of our students are Nigerians and international learners in the diaspora. During registration you select your country and time zone so we match you to convenient live 1-on-1 lesson slots.",
        sortOrder: 2,
        active: true,
        updatedAt: now,
      },
      {
        id: "faq_03",
        category: "Payments",
        question: "Which payment methods and currencies are supported?",
        answer:
          "We accept secure online payments in Nigerian Naira (NGN) via cards and bank transfer, as well as international USD card payments for diaspora and global learners.",
        sortOrder: 3,
        active: true,
        updatedAt: now,
      },
      {
        id: "faq_04",
        category: "Payments",
        question: "Is my enrolment confirmed immediately after submitting the form?",
        answer:
          "Submitting the registration form reserves your details with a pending status, but your enrolment is only confirmed once your online payment is verified. You will immediately receive a confirmation email with your transaction reference.",
        sortOrder: 4,
        active: true,
        updatedAt: now,
      },
      {
        id: "faq_05",
        category: "Store",
        question: "How does delivery work for musical instruments?",
        answer:
          "We offer 1–3 day Lagos metropolitan delivery, 3–6 day insured nationwide delivery across Nigeria, 5–10 day international DHL Express shipping, and free Lagos studio pickup. Every instrument is inspected before dispatch.",
        sortOrder: 5,
        active: true,
        updatedAt: now,
      },
      {
        id: "faq_06",
        category: "Careers",
        question: "What qualifications do I need to join the Shared Soundz teaching team?",
        answer:
          "We welcome qualified piano, violin, and multi-instrument educators with formal music training or graded certifications (ABRSM, MUSON, Trinity, or degree), reliable high-speed internet, and a passion for structured online teaching.",
        sortOrder: 6,
        active: true,
        updatedAt: now,
      },
    ]);
  }

  // 6. Seed Site Settings (admin-editable without code)
  const [settingsRow] = await db.select({ value: count() }).from(siteSettings);
  if ((settingsRow?.value ?? 0) === 0) {
    const defaults: Record<string, string> = {
      brandName: "Shared Soundz Musical Consult",
      tagline: "Enriching lives with soundz",
      heroEyebrow: "Online Music Academy / Instrument House / Educator Guild",
      heroHeadline: "Master piano & violin from anywhere in the world.",
      heroSubheadline:
        "Live 1-on-1 conservatory-grade online lessons, technician-vetted instruments delivered across Nigeria & the diaspora, and a home for exceptional music educators.",
      aboutHeading: "Built for musical excellence across Nigeria and the global diaspora.",
      aboutBody:
        "Shared Soundz Musical Consult bridges disciplined musical pedagogy with accessible digital delivery. Whether you are taking your first note on a digital keyboard in Lagos, preparing for an ABRSM violin grade in London, equipping your home studio, or joining our faculty of educators, every detail is designed around clarity, artistry, and measurable progress.",
      businessEmail: "hello@sharedsoundz.com",
      whatsappNumber: "+2348012345678",
      phoneDisplay: "+234 801 234 5678",
      location: "Victoria Island, Lagos, Nigeria — Serving Nigeria & Global Diaspora",
      instagramUrl: "https://instagram.com/sharedsoundz",
      youtubeUrl: "https://youtube.com/@sharedsoundz",
      facebookUrl: "https://facebook.com/sharedsoundz",
      shippingPolicy:
        "All instruments undergo pre-dispatch acoustic and tuning inspection. Delivery fees are calculated transparently at checkout based on your delivery zone.",
      paymentInfo:
        "We process secure NGN (cards and bank transfer) and international USD card payments online. Every completed payment generates an official transaction reference and email receipt.",
      careersSummary:
        "Shared Soundz Musical Consult recruits dedicated piano, violin, and music theory educators who combine strong musicianship with clear, empathetic online teaching.",
    };

    await db.insert(siteSettings).values(
      Object.entries(defaults).map(([key, value]) => ({
        key,
        value,
        updatedAt: now,
      })),
    );
  }
}

if (import.meta.main) {
  const { db } = createDatabase();
  await seedDatabase(db, {
    production: process.env.NODE_ENV === "production",
    adminPassword: process.env.ADMIN_PASSWORD,
  });
  console.log("Shared Soundz database seeded successfully.");
}
