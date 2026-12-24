import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Send } from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@shared-soundz/core";
import { apiFetch } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";

export function ContactPage() {
  const { bootstrap, bootstrapLoading } = useApp();
  const settings = bootstrap?.settings ?? {};
  const faqs = bootstrap?.faqs ?? [];

  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const faqInitialisedRef = useRef(false);
  useEffect(() => {
    if (faqs.length > 0 && !faqInitialisedRef.current) {
      faqInitialisedRef.current = true;
      setOpenFaqId(faqs[0]!.id);
    }
  }, [faqs]);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);

  const whatsappRaw = (settings.whatsappNumber ?? BRAND.defaultWhatsApp).replace(/[^0-9]/g, "");
  const whatsappUrl = `https://wa.me/${whatsappRaw}`;

  const socialLinks = [
    { label: "Instagram", href: settings.instagramUrl },
    { label: "YouTube", href: settings.youtubeUrl },
    { label: "Facebook", href: settings.facebookUrl },
  ].filter((s): s is { label: string; href: string } => Boolean(s.href));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await apiFetch("/api/enquiries", {
        method: "POST",
        body: JSON.stringify({ fullName, email, phone, subject, message, website }),
      });
      toast.success("Enquiry received. Our team will reply shortly.");
      setFullName("");
      setEmail("");
      setPhone("");
      setSubject("");
      setMessage("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send enquiry.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-10 md:py-14 space-y-16">
      <section className="space-y-3 pb-6 border-b border-[var(--line)]">
        <p className="text-[13.5px] font-medium text-[var(--brass)]">Admissions &amp; Support</p>
        <h1 className="font-editorial text-[clamp(36px,4.5vw,56px)] leading-[1.08] text-[var(--ink)]">
          Speak with us
        </h1>
        <p className="text-[16px] text-[var(--ink-muted)] max-w-2xl">
          Questions about online piano or violin lessons, selecting an instrument for home
          practice, diaspora shipping, or teaching applications.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left Directory */}
        <div className="lg:col-span-5 divide-y divide-[var(--line)] border-y border-[var(--line)]">
          <div className="py-5 space-y-1">
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">Official Email</div>
            <a
              href={`mailto:${settings.businessEmail || BRAND.defaultEmail}`}
              className="text-[18px] font-medium text-[var(--ink)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1.5"
            >
              {settings.businessEmail || BRAND.defaultEmail}
              <ArrowUpRight className="h-4 w-4 text-[var(--accent)]" />
            </a>
          </div>

          <div className="py-5 space-y-1">
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">WhatsApp Direct</div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[18px] font-medium text-[var(--ink)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1.5"
            >
              {settings.phoneDisplay || settings.whatsappNumber || BRAND.defaultWhatsApp}
              <ArrowUpRight className="h-4 w-4 text-[var(--accent)]" />
            </a>
          </div>

          <div className="py-5 space-y-1">
            <div className="text-[12px] font-medium text-[var(--ink-muted)]">
              Location &amp; Coverage
            </div>
            <div className="text-[15.5px] font-medium text-[var(--ink)]">
              {settings.location || BRAND.defaultLocation}
            </div>
          </div>

          {socialLinks.length > 0 && (
            <div className="py-5 space-y-2">
              <div className="text-[12px] font-medium text-[var(--ink-muted)]">Social Channels</div>
              <div className="flex flex-wrap gap-5 text-[14.5px] font-medium">
                {socialLinks.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--ink)] underline underline-offset-4 decoration-[var(--line-strong)] hover:text-[var(--accent)] hover:decoration-[var(--accent)]"
                  >
                    {s.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Enquiry Form (consistent surface treatment with CareersPage) */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="lg:col-span-7 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 md:p-9 space-y-5"
        >
          <h2 className="font-editorial text-[26px] text-[var(--ink)]">Send a message</h2>

          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="hidden"
            aria-hidden="true"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-[13px] font-medium text-[var(--ink)]">
              Full Name *
              <input
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="conservatory-input"
              />
            </label>
            <label className="space-y-1.5 text-[13px] font-medium text-[var(--ink)]">
              Email Address *
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="conservatory-input"
              />
            </label>
            <label className="space-y-1.5 text-[13px] font-medium text-[var(--ink)]">
              Phone / WhatsApp (Optional)
              <input
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="conservatory-input"
              />
            </label>
            <label className="space-y-1.5 text-[13px] font-medium text-[var(--ink)]">
              Subject *
              <input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Violin sizing or diaspora schedule"
                className="conservatory-input"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-[13px] font-medium text-[var(--ink)]">
            Message *
            <textarea
              required
              minLength={10}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="How can we help?"
              className="conservatory-input min-h-[112px]"
            />
          </label>

          <button type="submit" disabled={sending} className="btn-primary">
            <Send className="h-4 w-4" />
            {sending ? "Sending…" : "Send Enquiry"}
          </button>
        </form>
      </div>

      {/* Accessible FAQ Accordion */}
      <section id="faqs" className="space-y-6">
        <div className="space-y-1">
          <p className="text-[13px] font-medium text-[var(--brass)]">Frequently Asked Questions</p>
          <h2 className="font-editorial text-[clamp(30px,3.8vw,44px)] leading-[1.1] text-[var(--ink)]">
            Clear answers.
          </h2>
        </div>

        {bootstrapLoading ? (
          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)] animate-pulse">
            {[1, 2, 3].map((k) => (
              <div key={k} className="py-5">
                <div className="h-5 w-72 rounded bg-[var(--surface-subtle)]" />
              </div>
            ))}
          </div>
        ) : faqs.length === 0 ? (
          <p className="text-[14.5px] text-[var(--ink-muted)] py-4">
            No FAQs published yet. Send us an enquiry above or message us on WhatsApp.
          </p>
        ) : (
          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {faqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              const panelId = `faq-panel-${faq.id}`;
              const btnId = `faq-btn-${faq.id}`;
              return (
                <div key={faq.id}>
                  <button
                    id={btnId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full py-5 text-left flex items-center justify-between gap-4 hover:text-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <div className="flex flex-wrap items-baseline gap-3">
                      <span className="text-[12px] font-medium text-[var(--brass)] w-24 shrink-0">
                        {faq.category}
                      </span>
                      <span className="text-[16.5px] font-medium text-[var(--ink)]">
                        {faq.question}
                      </span>
                    </div>
                    <ChevronDown
                      strokeWidth={2}
                      className={`h-5 w-5 shrink-0 text-[var(--ink-muted)] transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={btnId}
                    hidden={!isOpen}
                    className="pb-5 sm:pl-[108px] text-[15px] text-[var(--ink-muted)] leading-relaxed max-w-3xl"
                  >
                    {faq.answer}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
