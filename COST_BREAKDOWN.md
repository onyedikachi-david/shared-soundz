# Cost Breakdown & Operational Budget (Section 14)

Shared Soundz Musical Consult is intentionally engineered with **zero proprietary CMS subscriptions, zero monthly e-commerce platform fees, and zero paid plugin licences**. Everything runs on open-source Bun + ElysiaJS + React + SQLite inside a single lightweight container.

---

## A. One-Time Setup & Development Costs

| Item | Notes | Estimated Range (NGN) | Estimated Range (USD) |
| --- | --- | --- | --- |
| **1. Initial Website Development** | Full-stack platform (Online Academy, Registration, Music Store, Cart/Checkout, Teacher Recruitment + CV uploads, Admin Dashboard, Grounded AI Assistant, Bachs payment & webhook integration, SEO & Responsive UI) — **implemented in this repository** | Scope-dependent (already built in codebase) | Scope-dependent (already built in codebase) |
| **2. Brand Photography & Copy Polish (Optional)** | Studio photos of instruments / faculty portraits | ₦0 – ₦150,000 | \$0 – \$100 |
| **3. Administrator Onboarding & Live Gateway Activation** | Configuring live Bachs API & webhook keys, DNS & SSL | Included in launch handover | Included in launch handover |

---

## B. Recurring Operational Costs (Minimal & Predictable)

| Item | Recommended Provider | Renewal Cycle | Estimated Cost (USD) | Estimated Cost (NGN approx.) |
| --- | --- | --- | --- | --- |
| **1. Domain Registration** | `.com` via Cloudflare Registrar / Namecheap (or `.com.ng`) | Annual | \$10 – \$12 / year | ₦16,000 – ₦20,000 / year |
| **2. Cloud Hosting (App + SQLite + Uploads)** | Hetzner Cloud CX22 / DigitalOcean / Fly.io / Railway (1 lightweight VPS or container) | Monthly (or Annual) | \$5 – \$10 / month (\$60 – \$120 / yr) | ₦8,000 – ₦16,000 / month |
| **3. SSL Certificate (HTTPS)** | Let's Encrypt / Cloudflare / Caddy | Auto-renewed | **\$0 (Free)** | **₦0 (Free)** |
| **4. Business Email & SMTP** | Zoho Mail Free/Lite or Brevo (300 transactional emails/day free) | Monthly / Annual | \$0 – \$1 / user / month | ₦0 – ₦2,000 / month |
| **5. Premium Plugins / Software Licences** | None required (custom open-source stack) | — | **\$0** | **₦0** |
| **6. AI Assistant** | **Included Grounded Assistant:** \$0/month (uses your live database). **Optional LLM Upgrade** (Gemini Flash / OpenAI mini): pay-as-you-go | Usage-based | **\$0 / month** (or \$2 – \$8 / mo optional LLM) | **₦0 / month** |
| **7. Database Backups** | Built-in Admin one-click download + optional Cloudflare R2 automated nightly sync | Monthly | **\$0** (free tier 10 GB) | **₦0** |

**Total Core Recurring Overhead:** **~\$70 – \$135 / year** (excluding per-transaction payment gateway fees).

---

## C. Transaction-Based Payment Gateway Charges (Pay-Only-When-Paid)

**Bachs** (`bachs.io`) charges no monthly platform subscription fee; per-transaction processing fees apply only when a student or shopper completes a payment in NGN (cards and Nigerian bank transfers) or USD (international cards).

*(Verify current published processing rates on bachs.io at go-live.)*
