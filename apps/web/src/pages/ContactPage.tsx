import { useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@shared-soundz/core";
import { PageHero } from "@/components/Paper.tsx";
import { apiFetch } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";

export function ContactPage() {
  const { bootstrap, bootstrapLoading } = useApp();
  const settings = bootstrap?.settings ?? {};
  const faqs = bootstrap?.faqs ?? [];

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);

  const whatsappRaw = (settings.whatsappNumber ?? BRAND.defaultWhatsApp).replace(/[^0-9]/g, "");
  const whatsappUrl = `https://wa.me/${whatsappRaw}`;

  const mail = settings.businessEmail || BRAND.defaultEmail;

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
    <>
      <PageHero
        tone="pear"
        title="Ask us anything"
        lead="Lessons, choosing an instrument, delivery or teaching with us."
        actions={
          <>
            <a href={whatsappUrl} target="_blank" rel="noreferrer" className="btn-primary">
              Chat on WhatsApp
            </a>
            <a href={`mailto:${mail}`} className="textlink break-all">
              {mail}
            </a>
          </>
        }
      />

      <div className="wrap-page py-16 md:py-24 grid grid-cols-1 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] gap-12 lg:gap-20 items-start">
        <div className="space-y-8 text-[18px]">
          <div>
            <h2 className="h-block">Call</h2>
            <a href={`tel:+${whatsappRaw}`} className="textlink">
              {settings.phoneDisplay || settings.whatsappNumber || BRAND.defaultWhatsApp}
            </a>
          </div>
          <div>
            <h2 className="h-block">Find us</h2>
            <p className="mt-2">{settings.location || BRAND.defaultLocation}</p>
          </div>
          {socialLinks.length > 0 && (
            <div>
              <h2 className="h-block">Follow</h2>
              <div className="flex flex-wrap gap-x-6">
                {socialLinks.map((l) => (
                  <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="textlink">
                    {l.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="card p-6 md:p-10 space-y-5"
        >
          <h2 className="h-block">Or write to us here</h2>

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
            <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
              Full Name *
              <input
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="conservatory-input"
              />
            </label>
            <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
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
            <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
              Phone / WhatsApp (Optional)
              <input
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="conservatory-input"
              />
            </label>
            <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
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

          <label className="block space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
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
            {sending ? "Sending…" : "Send message"}
          </button>
        </form>
      </div>

      <section id="faqs" className="pband tone-sugar scroll-mt-16">
        <div className="wrap-page grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-20">
          <h2 className="h-section">Questions people ask</h2>
          {bootstrapLoading ? (
            <p role="status">Loading…</p>
          ) : faqs.length === 0 ? (
            <p className="text-[18px]">Nothing here yet. Send us your question and we will reply.</p>
          ) : (
            <div className="border-b-2 border-[var(--ink)]">
              {faqs.map((faq, i) => (
                <details key={faq.id} open={i === 0} className="fold border-t-2 border-[var(--ink)]">
                  <summary className="py-4 text-[19px] leading-snug">{faq.question}</summary>
                  <p className="pb-6 max-w-[62ch] text-[17px] leading-relaxed">{faq.answer}</p>
                </details>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
