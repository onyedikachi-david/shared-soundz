import { ArrowRight, ArrowUpRight } from "lucide-react";
import { AppLink, ConservatoryImage } from "@/components/StudioPrimitives.tsx";
import { useApp } from "@/lib/context.tsx";

export function AboutPage() {
  const { bootstrap, bootstrapLoading, bootstrapError, refetchBootstrap } = useApp();
  const settings = bootstrap?.settings ?? {};
  const faculty = bootstrap?.faculty ?? [];

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-10 md:py-16 space-y-16 md:space-y-20">
      {/* Split Conservatory Introduction */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <p className="text-[13.5px] font-medium text-[var(--brass)]">
            About Shared Soundz Musical Consult
          </p>
          <h1 className="font-editorial text-[clamp(36px,4.5vw,56px)] leading-[1.08] text-[var(--ink)]">
            {settings.aboutHeading ||
              "Serious music education for learners in Nigeria and abroad."}
          </h1>
          <p className="text-[16px] leading-[1.68] text-[var(--ink-muted)] max-w-[56ch]">
            {settings.aboutBody ||
              "Founded in Lagos by working performers and music educators, Shared Soundz pairs weekly live one-on-one piano and violin tuition with an in-house workshop that inspects and voices every instrument before delivery."}
          </p>
        </div>
        <figure className="lg:col-span-6 rounded-2xl overflow-hidden bg-[var(--stage)] border border-[var(--line)]">
          <ConservatoryImage
            src="/images/piano-lessons.jpg"
            alt="Pianist hands demonstrating phrasing on an upright piano"
            loading="eager"
            width={1344}
            height={756}
            className="w-full aspect-[16/10] object-cover block"
          />
        </figure>
      </section>

      {/* Hairline-Divided 3-Column Conservatory Standards */}
      <section
        aria-label="How we teach and equip students"
        className="grid grid-cols-1 md:grid-cols-3 border-y border-[var(--line)] divide-y md:divide-y-0 md:divide-x divide-[var(--line)]"
      >
        {[
          {
            title: "Structured weekly tuition",
            body: "Every Beginner, Intermediate, and Premium track runs on a 12-week syllabus covering posture, sight-reading, ear training, and repertoire milestones—preparing students for personal fluency or graded exams (ABRSM and MUSON).",
          },
          {
            title: "Instruments checked before dispatch",
            body: "Each digital piano, acoustic upright, and violin sold in our store is inspected by practicing musicians for key action, intonation, and bridge setup before courier pickup or DHL air freight.",
          },
          {
            title: "Built for Lagos and the diaspora",
            body: "Students schedule lessons across WAT, GMT, EST, CST, and CET with clear tuition and delivery pricing in both Nigerian Naira (NGN) and US Dollars (USD).",
          },
        ].map((item) => (
          <div key={item.title} className="py-8 md:px-8 first:md:pl-0 last:md:pr-0 space-y-2.5">
            <h2 className="font-editorial text-[24px] leading-snug text-[var(--ink)]">
              {item.title}
            </h2>
            <p className="text-[14.5px] text-[var(--ink-muted)] leading-relaxed">{item.body}</p>
          </div>
        ))}
      </section>

      {/* Approved Faculty Roster */}
      <section className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
          <div className="space-y-1">
            <p className="text-[13px] font-medium text-[var(--brass)]">Faculty Roster</p>
            <h2 className="font-editorial text-[clamp(30px,3.8vw,44px)] leading-[1.1] text-[var(--ink)]">
              Approved teaching faculty.
            </h2>
          </div>
          <AppLink to="/careers" className="btn-secondary">
            Apply to Teach
            <ArrowUpRight className="h-4 w-4" />
          </AppLink>
        </div>

        {bootstrapError ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-wrap items-center justify-between gap-4">
            <p className="text-[14px] text-[var(--ink-2)]">
              Unable to load faculty records right now.
            </p>
            <button type="button" onClick={refetchBootstrap} className="btn-secondary">
              Retry
            </button>
          </div>
        ) : bootstrapLoading ? (
          <div className="divide-y divide-[var(--line)] animate-pulse">
            {[1, 2].map((k) => (
              <div key={k} className="py-7 grid grid-cols-1 md:grid-cols-12 gap-6">
                <div className="md:col-span-4 space-y-2">
                  <div className="h-6 w-48 rounded bg-[var(--surface-subtle)]" />
                  <div className="h-4 w-32 rounded bg-[var(--surface-subtle)]" />
                </div>
                <div className="md:col-span-8 space-y-2">
                  <div className="h-4 w-full rounded bg-[var(--surface-subtle)]" />
                  <div className="h-4 w-3/4 rounded bg-[var(--surface-subtle)]" />
                </div>
              </div>
            ))}
          </div>
        ) : faculty.length === 0 ? (
          <p className="text-[14.5px] text-[var(--ink-muted)] py-4">
            Faculty profiles are currently being updated. Contact admissions to request a teacher
            introduction before enrolling.
          </p>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {faculty.map((teacher) => (
              <article
                key={teacher.id}
                className="py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start"
              >
                <div className="md:col-span-4 space-y-1">
                  <div className="text-[12.5px] text-[var(--ink-muted)]">{teacher.country}</div>
                  <h3 className="font-editorial text-[24px] text-[var(--ink)]">
                    {teacher.fullName}
                  </h3>
                  <div className="text-[14px] font-medium text-[var(--accent)]">
                    {teacher.instrumentSpecialisation}
                  </div>
                </div>
                <div className="md:col-span-3 text-[13.5px] text-[var(--ink-2)]">
                  <div className="text-[12px] font-medium text-[var(--ink-muted)] mb-1">
                    Qualifications
                  </div>
                  {teacher.qualifications}
                </div>
                <p className="md:col-span-5 text-[14.5px] text-[var(--ink-2)] leading-relaxed">
                  {teacher.biography}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Calm Charcoal Closing Strip */}
      <section className="rounded-2xl bg-[var(--stage)] text-[var(--ink-on-dark)] p-8 md:p-12 flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <p className="text-[13px] font-medium text-[var(--champagne)]">Next Step</p>
          <h2 className="font-editorial text-[clamp(28px,3.4vw,42px)] leading-[1.1]">
            Start weekly lessons or equip your home studio.
          </h2>
        </div>
        <div className="flex flex-wrap gap-3">
          <AppLink to="/academy/register" className="btn-on-dark">
            Enrol in Lessons
            <ArrowRight className="h-4 w-4" />
          </AppLink>
          <AppLink
            to="/store"
            className="inline-flex items-center justify-center min-h-11 rounded-full border border-white/25 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-white/10 transition-colors"
          >
            Visit Music Store
          </AppLink>
        </div>
      </section>
    </div>
  );
}
