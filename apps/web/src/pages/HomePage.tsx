import { useState } from "react";
import { ArrowRight, Check, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, SHIPPING_ZONES } from "@shared-soundz/core";
import { LessonRoomShowcase } from "@/components/LessonRoomShowcase.tsx";
import { usePlayableConservatory } from "@/components/PlayableInstrumentStage.tsx";
import { AppLink, ConservatoryImage } from "@/components/StudioPrimitives.tsx";
import { useApp } from "@/lib/context.tsx";

type OfferingTab = "piano" | "violin" | "store";

export function HomePage() {
  const { currency, bootstrap, bootstrapLoading, bootstrapError, refetchBootstrap, addToCart } =
    useApp();
  const [activeTab, setActiveTab] = useState<OfferingTab>("piano");
  const { stage, transport } = usePlayableConservatory();

  const settings = bootstrap?.settings ?? {};
  const programmes = bootstrap?.programmes ?? [];
  const products = bootstrap?.products ?? [];
  const shippingZones = bootstrap?.shippingZones ?? SHIPPING_ZONES;

  const pianoProgrammes = programmes.filter((p) => p.instrument === "piano");
  const violinProgrammes = programmes.filter((p) => p.instrument === "violin");
  const featuredProducts = products.slice(0, 3);

  const tabs: Array<{ id: OfferingTab; label: string }> = [
    { id: "piano", label: "Online Piano" },
    { id: "violin", label: "Online Violin" },
    { id: "store", label: "Instrument Store" },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowRight"
        ? (idx + 1) % tabs.length
        : (idx - 1 + tabs.length) % tabs.length;
    setActiveTab(tabs[nextIdx]!.id);
  };

  return (
    <div>
      {/* 1. Calm Conservatory Hero + Playable Stage */}
      <section className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 pt-10 md:pt-14 pb-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-[13.5px] font-medium text-[var(--brass)]">
              Online Piano &amp; Violin Conservatory · Nigeria &amp; Diaspora
            </p>

            <h1 className="font-editorial text-[clamp(40px,4.8vw,64px)] leading-[1.06] text-[var(--ink)] text-balance">
              {settings.heroHeadline ||
                "Disciplined piano and violin tuition, taught live one-on-one."}
            </h1>

            <p className="text-[16px] leading-[1.65] text-[var(--ink-muted)] max-w-[54ch]">
              {settings.heroSubheadline ||
                "Study with vetted faculty across Nigerian (WAT) and international time zones, or order technician-inspected instruments delivered to your door."}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <AppLink to="/academy/register" className="btn-primary">
                Enrol in Lessons
                <ArrowRight className="h-4 w-4" />
              </AppLink>
              <AppLink to="/store" className="btn-secondary">
                Explore Instrument Store
              </AppLink>
            </div>

            <dl className="pt-4 border-t border-[var(--line)] grid grid-cols-3 gap-4 text-[13px]">
              <div>
                <dt className="text-[var(--ink-muted)]">Format</dt>
                <dd className="font-medium text-[var(--ink)] mt-0.5">Live 1-on-1 Meet</dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Currencies</dt>
                <dd className="font-data text-[var(--ink)] mt-0.5">NGN &amp; USD</dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Instruments</dt>
                <dd className="font-medium text-[var(--ink)] mt-0.5">Technician-vetted</dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">{stage}</div>
        </div>

        {/* Transport & Quick Scroll Strip */}
        <div className="mt-8 border-t border-[var(--line)]">{transport}</div>
      </section>

      {/* 2. Interactive Live Lesson Studio Preview */}
      <LessonRoomShowcase />

      {/* 3. Programmes & Instruments Overview */}
      <section className="py-16 md:py-24 px-4 sm:px-6 lg:px-10 bg-[var(--surface)] border-t border-[var(--line)]">
        <div className="mx-auto max-w-[1280px] space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <p className="text-[13px] font-medium text-[var(--brass)]">Academy &amp; Store</p>
              <h2 className="font-editorial text-[clamp(32px,3.8vw,48px)] leading-[1.08] text-[var(--ink)]">
                Choose your track or equip your practice room.
              </h2>
            </div>

            <div
              role="tablist"
              aria-label="Conservatory offerings"
              className="inline-flex flex-wrap gap-1.5 rounded-full bg-[var(--surface-subtle)] p-1 border border-[var(--line)]"
            >
              {tabs.map((tab, idx) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`home-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`home-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-full px-4 py-2 text-[13.5px] font-medium transition-colors cursor-pointer ${
                      selected
                        ? "bg-[var(--stage)] text-[var(--ink-on-dark)]"
                        : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {bootstrapError ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-6 flex flex-wrap items-center justify-between gap-4">
              <p className="text-[14px] text-[var(--ink-2)]">
                Could not load programmes and instruments right now.
              </p>
              <button type="button" onClick={refetchBootstrap} className="btn-secondary">
                Try again
              </button>
            </div>
          ) : bootstrapLoading ? (
            <div className="divide-y divide-[var(--line)] border-y border-[var(--line)] animate-pulse">
              {[1, 2, 3].map((k) => (
                <div key={k} className="py-6 flex justify-between gap-6">
                  <div className="space-y-2 w-1/2">
                    <div className="h-5 w-48 rounded bg-[var(--surface-subtle)]" />
                    <div className="h-4 w-72 rounded bg-[var(--surface-subtle)]" />
                  </div>
                  <div className="h-9 w-28 rounded-full bg-[var(--surface-subtle)]" />
                </div>
              ))}
            </div>
          ) : (
            <div
              id={`home-panel-${activeTab}`}
              role="tabpanel"
              aria-labelledby={`home-tab-${activeTab}`}
            >
              {activeTab === "piano" && (
                <ProgrammeLedger
                  items={pianoProgrammes}
                  currency={currency}
                  emptyLabel="Piano programmes are currently being updated."
                />
              )}
              {activeTab === "violin" && (
                <ProgrammeLedger
                  items={violinProgrammes}
                  currency={currency}
                  emptyLabel="Violin programmes are currently being updated."
                />
              )}
              {activeTab === "store" && (
                <div className="space-y-6">
                  {featuredProducts.length === 0 ? (
                    <p className="py-8 text-[14.5px] text-[var(--ink-muted)]">
                      Store catalogue is currently being restocked.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      {featuredProducts.map((prod) => (
                        <article
                          key={prod.id}
                          className="rounded-2xl border border-[var(--line)] bg-[var(--canvas)] overflow-hidden flex flex-col"
                        >
                          <div className="aspect-[16/10] bg-[var(--stage)] overflow-hidden">
                            <ConservatoryImage
                              src={prod.images[0] ?? "/images/accessories.jpg"}
                              alt={prod.name}
                              width={1344}
                              height={756}
                              className="w-full h-full object-cover block"
                            />
                          </div>
                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-1.5">
                              <h3 className="font-editorial text-[21px] leading-snug text-[var(--ink)]">
                                {prod.name}
                              </h3>
                              <p className="text-[13.5px] text-[var(--ink-muted)] line-clamp-2 leading-relaxed">
                                {prod.description}
                              </p>
                            </div>
                            <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--line)]">
                              <span className="font-data text-[16px] font-medium text-[var(--ink)]">
                                {formatMoney(
                                  currency === "USD" ? prod.priceUsd : prod.priceNgn,
                                  currency,
                                )}
                              </span>
                              <button
                                type="button"
                                disabled={prod.stock <= 0}
                                onClick={() => {
                                  addToCart(prod, 1);
                                  toast.success(`Added ${prod.name} to your bag.`);
                                }}
                                className="btn-secondary !min-h-9 !px-3.5 !py-1.5 !text-[13px]"
                              >
                                <ShoppingBag className="h-3.5 w-3.5" />
                                {prod.stock > 0 ? "Add to bag" : "Out of stock"}
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  <div className="pt-2">
                    <AppLink to="/store" className="btn-secondary">
                      View full instrument catalogue
                      <ArrowRight className="h-4 w-4" />
                    </AppLink>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 4. Honest Enrolment & Delivery Standards (replaces broken 100% chart & fake CLI) */}
      <section className="py-16 md:py-24 px-4 sm:px-6 lg:px-10 border-t border-[var(--line)]">
        <div className="mx-auto max-w-[1280px] grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-[13px] font-medium text-[var(--brass)]">How Enrolment Works</p>
            <h2 className="font-editorial text-[clamp(30px,3.6vw,44px)] leading-[1.1] text-[var(--ink)]">
              Clear steps from first enquiry to first lesson.
            </h2>
            <ol className="space-y-4 pt-2 text-[14.5px] text-[var(--ink-2)]">
              {[
                {
                  title: "Select instrument and tier",
                  detail:
                    "Choose Beginner, Intermediate, or Premium tuition in NGN or USD with full curriculum visibility.",
                },
                {
                  title: "Complete secure online payment",
                  detail:
                    "Pay in NGN (cards or bank transfer) or USD (international cards). Enrolments and store orders are confirmed only after payment verification, with an automatic email receipt.",
                },
                {
                  title: "Receive faculty assignment and Google Meet link",
                  detail:
                    "Your coordinator matches your time zone and publishes your 12-week timetable inside My Studio.",
                },
              ].map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
                    <Check className="h-3 w-3" strokeWidth={2.5} />
                  </span>
                  <div>
                    <div className="font-medium text-[var(--ink)]">{item.title}</div>
                    <p className="text-[13.5px] text-[var(--ink-muted)] mt-0.5 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <p className="text-[13px] font-medium text-[var(--brass)]">
              Instrument Delivery &amp; Pickup Timelines
            </p>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
              <div className="divide-y divide-[var(--line)]">
                {shippingZones.map((zone) => (
                  <div
                    key={zone.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="font-medium text-[15px] text-[var(--ink)]">{zone.label}</div>
                      <p className="text-[13px] text-[var(--ink-muted)]">{zone.description}</p>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <div className="font-data text-[13.5px] font-medium text-[var(--accent)]">
                        {zone.eta}
                      </div>
                      <div className="font-data text-[12.5px] text-[var(--ink-muted)]">
                        {zone.feeNgn === 0
                          ? "Free"
                          : formatMoney(
                              currency === "USD" ? zone.feeUsd : zone.feeNgn,
                              currency,
                            )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Calm Charcoal Closing Call-to-Action */}
      <section className="px-4 sm:px-6 lg:px-10 pb-16 md:pb-20">
        <div className="mx-auto max-w-[1280px] rounded-2xl bg-[var(--stage)] text-[var(--ink-on-dark)] p-8 md:p-14 flex flex-wrap items-center justify-between gap-8">
          <div className="space-y-3 max-w-xl">
            <p className="text-[13px] font-medium text-[var(--champagne)]">
              Admissions Open · Nigeria &amp; Global Diaspora
            </p>
            <h2 className="font-editorial text-[clamp(30px,3.8vw,46px)] leading-[1.08]">
              Begin your next term with a dedicated teacher.
            </h2>
            <p className="text-[15px] text-[var(--ink-on-dark-muted)] leading-relaxed">
              Reserve a weekly piano or violin slot, or speak with our faculty about choosing the
              right instrument for home practice.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <AppLink to="/academy/register" className="btn-on-dark">
              Register for Lessons
              <ArrowRight className="h-4 w-4" />
            </AppLink>
            <AppLink
              to="/contact"
              className="inline-flex items-center justify-center min-h-11 rounded-full border border-white/25 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-white/10 transition-colors"
            >
              Ask Admissions
            </AppLink>
          </div>
        </div>
      </section>
    </div>
  );
}

function ProgrammeLedger({
  items,
  currency,
  emptyLabel,
}: {
  items: Array<{
    id: string;
    title: string;
    tier: string;
    duration: string;
    lessonFrequency: string;
    feeNgn: number;
    feeUsd: number;
  }>;
  currency: "NGN" | "USD";
  emptyLabel: string;
}) {
  if (items.length === 0) {
    return <p className="py-8 text-[14.5px] text-[var(--ink-muted)]">{emptyLabel}</p>;
  }
  return (
    <div className="space-y-6">
      <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {items.map((p) => (
          <div
            key={p.id}
            className="py-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <div className="text-[12.5px] font-medium capitalize text-[var(--brass)]">
                {p.tier} tier · {p.duration}
              </div>
              <h3 className="font-editorial text-[24px] text-[var(--ink)]">{p.title}</h3>
              <p className="text-[13.5px] text-[var(--ink-muted)]">{p.lessonFrequency}</p>
            </div>
            <div className="flex items-center gap-5 shrink-0">
              <div className="text-left md:text-right">
                <div className="font-data text-[20px] font-medium text-[var(--ink)]">
                  {formatMoney(currency === "USD" ? p.feeUsd : p.feeNgn, currency)}
                </div>
                <div className="font-data text-[12px] text-[var(--ink-muted)]">per term</div>
              </div>
              <AppLink to={`/academy/register?programme=${p.id}`} className="btn-primary">
                Enrol
                <ArrowRight className="h-4 w-4" />
              </AppLink>
            </div>
          </div>
        ))}
      </div>
      <div>
        <AppLink to="/academy" className="btn-secondary">
          Compare all curricula
          <ArrowRight className="h-4 w-4" />
        </AppLink>
      </div>
    </div>
  );
}
