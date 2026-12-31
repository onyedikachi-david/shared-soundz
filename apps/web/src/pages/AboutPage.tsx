import { Collage, LoadError, PageHero } from "@/components/Paper.tsx";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import { useApp } from "@/lib/context.tsx";

/** Wording the site first shipped with. Anything else in admin settings is the owner's own. */
const ORIGINAL_HEADING = "Built for musical excellence across Nigeria";
const ORIGINAL_BODY = "Shared Soundz Musical Consult bridges disciplined";

const PROMISES = [
  {
    title: "One teacher, one student",
    body: "Every lesson is live and one to one, following a 12-week plan from posture to a recital piece.",
  },
  {
    title: "Your days, your time",
    body: "You choose the lesson days and start time, in your own time zone. Parents can choose for a child.",
  },
  {
    title: "Instruments checked by players",
    body: "Pianos and violins are inspected before they leave us, for delivery in Nigeria and abroad.",
  },
];

export function AboutPage() {
  const { bootstrap, bootstrapLoading, bootstrapError, refetchBootstrap } = useApp();
  const settings = bootstrap?.settings ?? {};
  const faculty = bootstrap?.faculty ?? [];

  const heading =
    settings.aboutHeading && !settings.aboutHeading.startsWith(ORIGINAL_HEADING)
      ? settings.aboutHeading
      : "A music school that comes to you";
  const body =
    settings.aboutBody && !settings.aboutBody.startsWith(ORIGINAL_BODY)
      ? settings.aboutBody
      : "Shared Soundz teaches piano and violin online from Lagos, and sells the instruments to play them on.";

  return (
    <>
      <PageHero
        tone="coral"
        title={heading}
        lead={body}
        actions={
          <AppLink to="/academy" className="btn-primary">
            See the courses
          </AppLink>
        }
        aside={
          <Collage
            src="/images/piano-lessons.jpg"
            alt="Hands playing a digital piano at home"
            mats={["accent", "pear"]}
          />
        }
      />

      <section className="wrap-page py-16 md:py-24 grid gap-10 md:grid-cols-3 md:gap-12">
        {PROMISES.map((p) => (
          <div key={p.title} className="space-y-3">
            <h2 className="h-block">{p.title}</h2>
            <p className="text-[17px] leading-relaxed text-[var(--ink-2)] max-w-[38ch]">{p.body}</p>
          </div>
        ))}
      </section>

      <section className="pband tone-blue">
        <div className="wrap-page space-y-12">
          <h2 className="h-section">Meet your teachers</h2>
          {bootstrapError ? (
            <LoadError what="our teachers" onRetry={refetchBootstrap} />
          ) : bootstrapLoading ? (
            <p role="status">Loading teachers…</p>
          ) : faculty.length === 0 ? (
            <p className="text-[18px]">
              Teacher profiles are being updated. Contact us for an introduction before you enrol.
            </p>
          ) : (
            <div className="grid gap-8">
              {faculty.map((t, i) => (
                <article
                  key={t.id}
                  className={`paper ${i % 2 ? "paper--b tone-sugar lg:ml-24" : "tone-pear lg:mr-24"} px-7 py-12 md:p-14 grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end`}
                >
                  <h3 className="h-name">{t.fullName}</h3>
                  <div className="space-y-3 text-[17px] leading-relaxed">
                    <p className="font-semibold">
                      {t.instrumentSpecialisation}, {t.country}
                    </p>
                    <p>{t.biography}</p>
                    <p>{t.qualifications}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="wrap-page py-20 md:py-28 flex flex-wrap items-end justify-between gap-8">
        <h2 className="h-section">Do you teach? Come and play with us.</h2>
        <AppLink to="/careers" className="btn-primary">
          Apply to teach
        </AppLink>
      </section>
    </>
  );
}
