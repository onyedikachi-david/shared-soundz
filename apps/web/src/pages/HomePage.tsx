import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { CURRENCIES, formatMoney, siteCopy } from "@shared-soundz/core";
import { LessonWeekPicker } from "@/components/LessonWeekPicker.tsx";
import { Face } from "@/components/TeacherParts.tsx";
import { PaperPiano } from "@/components/PaperPiano.tsx";
import { AppLink, ConservatoryImage } from "@/components/StudioPrimitives.tsx";
import type { ProductDto, ProgrammeDto } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";
import {
  DAY_NAMES,
  courseLabel,
  courseName,
  fitDays,
  formatDays,
  formatHour,
  LESSON_DAYS,
  PRIORITY_TIMEZONES,
  registerLink,
  scheduleOf,
  timeInLagos,
  timezoneFor,
  type LessonSlots,
} from "@/lib/schedule.ts";
import "@/styles/home.css";

/** Milestones from the 24-lesson curriculum the server schedules. */
const TERM: Record<string, Array<[lesson: number, topic: string]>> = {
  piano: [
    [1, "Posture and finding your way round the keys"],
    [5, "C and G major scales"],
    [7, "Your first piece, hands together"],
    [14, "Syncopation, dotted rhythms and groove"],
    [18, "Playing melodies back by ear"],
    [24, "Your end-of-term recital"],
  ],
  violin: [
    [1, "Holding the violin and balancing the bow"],
    [5, "G and D major scales"],
    [7, "Your first folk melody"],
    [14, "Playing loud and soft, on purpose"],
    [19, "Tuning and intervals by ear"],
    [24, "Your end-of-term showcase"],
  ],
};

/** Wording the site first shipped with. Anything else in admin settings is the owner's own. */
const ORIGINAL_HEADLINE = "Master piano & violin from anywhere in the world.";

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cityOf = (tz: string) => (tz.split("/").at(-1) ?? tz).replace(/_/g, " ");

export function HomePage() {
  const { bootstrap, navigate } = useApp();
  const settings = bootstrap?.settings ?? {};
  const [picked, setPicked] = useState<LessonSlots | null>(null);
  const [programmeId, setProgrammeId] = useState("");

  const programmes = bootstrap?.programmes ?? [];
  const programme =
    programmes.find((p) => p.id === programmeId) ??
    programmes.find((p) => p.instrument === "piano" && p.tier === "beginner") ??
    programmes[0];
  const schedule = programme ? scheduleOf(programme) : { sessionsPerWeek: 2, allottedMinutes: 45 };

  const slots: LessonSlots = picked
    ? { ...picked, days: picked.days.slice(-schedule.sessionsPerWeek) }
    : { days: fitDays([2, 4], schedule.sessionsPerWeek), hour: 18 };

  const choose = (next: ProgrammeDto) => {
    setProgrammeId(next.id);
    setPicked({ ...slots, days: fitDays(slots.days, scheduleOf(next).sessionsPerWeek) });
  };

  const startOn = (day: number) => {
    setPicked({
      hour: slots.hour ?? 18,
      days: fitDays([...slots.days.filter((d) => d !== day), day], schedule.sessionsPerWeek),
    });
    navigate("#book");
  };

  const headline =
    settings.heroHeadline && settings.heroHeadline !== ORIGINAL_HEADLINE
      ? settings.heroHeadline
      : "Piano and violin, with someone listening";
  const lead = siteCopy(
    settings,
    "heroSubheadline",
    "Live one-to-one lessons online, from a music school in Lagos.",
  );

  return (
    <div className="home">
      <PaperPiano>
        {({ play, playing }) => (
          <div className="wrap stage">
            <div className="say">
              <h1>{headline}</h1>
              <p className="lead">{lead}</p>
              <div className="acts">
                <a
                  className="btn btn--ink"
                  href="#book"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate("#book");
                  }}
                >
                  Choose your lesson times
                </a>
                <button type="button" className="quiet" onClick={play} disabled={playing}>
                  Hear the tune
                </button>
              </div>
            </div>
            <div className="collage">
              <i className="mat m1" />
              <i className="mat m2" />
              <figure className="tornpic">
                <ConservatoryImage
                  src="/images/violin.jpg"
                  alt="A violin and its bow lying on dark slate"
                  loading="eager"
                  decoding="sync"
                  fetchPriority="high"
                  width={1344}
                  height={756}
                />
              </figure>
            </div>
          </div>
        )}
      </PaperPiano>

      <TermSection />

      <section className="book" id="book">
        <div className="wrap">
          <h2>Your week, with music in it</h2>
          <BookingDesk
            slots={slots}
            onSlots={setPicked}
            programmeId={programme?.id ?? ""}
            onChoose={choose}
          />
        </div>
      </section>

      <TeachersSection />

      <section className="room">
        <figure className="tornpic">
          <ConservatoryImage
            src="/images/piano-lessons.jpg"
            alt="Hands playing a digital piano at home"
            width={1344}
            height={756}
          />
        </figure>
        <div className="sheet">
          <h2>Your front room is the classroom</h2>
          <p>
            Lessons run on Google Meet or Zoom. Bring a phone or laptop, and your instrument.
          </p>
        </div>
      </section>

      <ShopSection />

      <section className="band start">
        <div className="wrap">
          <h2>Pick a day and play</h2>
        </div>
        <div className="days">
          {LESSON_DAYS.map((d, i) => (
            <button
              key={d}
              type="button"
              className={`daykey t${(i % 4) + 1}`}
              onClick={() => startOn(d)}
            >
              <span>{DAY_NAMES[d]}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Choices<T extends string>({
  legend,
  hideLegend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  hideLegend?: boolean;
  name: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className={hideLegend ? "sr-only" : undefined}>{legend}</legend>
      <div className="opts">
        {options.map((o) => (
          <span key={o.value} className="opt">
            <input
              type="radio"
              id={`${name}-${o.value}`}
              name={name}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
            />
            <label htmlFor={`${name}-${o.value}`}>{o.label}</label>
          </span>
        ))}
      </div>
    </fieldset>
  );
}

function TermSection() {
  const [instrument, setInstrument] = useState("piano");
  return (
    <section className="band term" id="term">
      <div className="wrap">
        <header>
          <h2>Start with one tune. Finish with a recital.</h2>
          <Choices
            legend="Course"
            hideLegend
            name="term"
            options={Object.keys(TERM).map((k) => ({ value: k, label: capitalise(k) }))}
            value={instrument}
            onChange={setInstrument}
          />
        </header>
        <ol className="climb">
          {TERM[instrument]!.map(([lesson, topic], i) => (
            <li key={lesson} className="sheet" style={{ "--n": i } as CSSProperties}>
              <b>
                <small>Lesson</small>
                {lesson}
              </b>
              <p>{topic}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function BookingDesk({
  slots,
  onSlots,
  programmeId,
  onChoose,
}: {
  slots: LessonSlots;
  onSlots: (s: LessonSlots) => void;
  programmeId: string;
  onChoose: (programme: ProgrammeDto) => void;
}) {
  const { bootstrap, bootstrapError, refetchBootstrap, currency, setCurrency, user } = useApp();
  const [pickedZone, setPickedZone] = useState<string | null>(null);
  const zone = pickedZone ?? timezoneFor(user);
  const zones = [...new Set([zone, ...PRIORITY_TIMEZONES])];

  const programmes = bootstrap?.programmes ?? [];
  const programme = programmes.find((p) => p.id === programmeId);

  if (!programme) {
    return (
      <div className="desk-empty" role="status">
        {bootstrapError ? (
          <>
            <p>We couldn’t load the courses just now.</p>
            <button type="button" className="btn" onClick={refetchBootstrap}>
              Try again
            </button>
          </>
        ) : bootstrap ? (
          <p>Enrolment is closed at the moment. Please check back soon.</p>
        ) : (
          <p>Loading courses…</p>
        )}
      </div>
    );
  }

  const { sessionsPerWeek, allottedMinutes, totalSessions, weeks } = scheduleOf(programme);
  const missing = sessionsPerWeek - slots.days.length;
  const inLagos = timeInLagos(slots, zone);
  const instruments = [...new Set(programmes.map((p) => p.instrument))];
  const courses = programmes.filter((p) => p.instrument === programme.instrument);
  const chooseInstrument = (instrument: string) => {
    const options = programmes.filter((p) => p.instrument === instrument);
    const next = options.find((p) => p.tier === programme.tier) ?? options[0];
    if (next) onChoose(next);
  };

  return (
    <div className="desk">
      <div className="ctl">
        <div className="pair">
          <Choices
            legend="What do you want to play?"
            name="instrument"
            options={instruments.map((i) => ({ value: i, label: capitalise(i) }))}
            value={programme.instrument}
            onChange={chooseInstrument}
          />
          <Choices
            legend="Which course?"
            name="tier"
            options={courses.map((p) => ({ value: p.id, label: courseLabel(p, programmes) }))}
            value={programme.id}
            onChange={(id) => {
              const next = courses.find((p) => p.id === id);
              if (next) onChoose(next);
            }}
          />
        </div>
        <LessonWeekPicker
          slots={slots}
          onChange={onSlots}
          perWeek={sessionsPerWeek}
          minutes={allottedMinutes}
        />
        <div>
          <label className="field-label" htmlFor="home-zone">
            Where will you be playing?
          </label>
          <select id="home-zone" value={zone} onChange={(e) => setPickedZone(e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {cityOf(z)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="sheet slip">
        <h3 aria-live="polite">
          {courseName(programme, programmes)}
          {missing > 0
            ? `. Choose ${missing} more ${missing === 1 ? "day" : "days"}.`
            : `, ${formatDays(slots.days, "s")} at ${formatHour(slots.hour ?? 18)}.`}
        </h3>
        <p className="price">
          {formatMoney(currency === "USD" ? programme.feeUsd : programme.feeNgn, currency)}
        </p>
        <p>
          for {weeks} weeks: {totalSessions} lessons of {allottedMinutes} minutes
        </p>
        <p className="zone">
          Times are in {cityOf(zone)} time.{inLagos ? ` In Lagos, that is ${inLagos}.` : ""}
        </p>
        <Choices
          legend="Currency"
          hideLegend
          name="currency"
          options={CURRENCIES.map((c) => ({ value: c, label: c === "NGN" ? "Naira" : "Dollars" }))}
          value={currency}
          onChange={setCurrency}
        />
        <AppLink className="btn btn--ink" to={registerLink(programme.id, slots, zone)}>
          Enrol in {programme.instrument}
        </AppLink>
      </div>
    </div>
  );
}

function TeachersSection() {
  const { bootstrap } = useApp();
  const faculty = (bootstrap?.faculty ?? []).slice(0, 4);
  if (faculty.length === 0) return null;
  return (
    <section className="teach" id="teachers">
      <div className="wrap">
        <h2>The people on your call</h2>
        <div className="duo">
          {faculty.map((t) => (
            <article key={t.id} className="sheet">
              <h3>{t.fullName}</h3>
              <div>
                {t.photoUrl && <Face name={t.fullName} url={t.photoUrl} large />}
                <p>{t.instrumentSpecialisation}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Up to three products, one per category, so the row never shows the same photo twice. */
function pickProducts(products: ProductDto[]): ProductDto[] {
  const wanted = ["digital-pianos", "acoustic-pianos", "violins"];
  return wanted.flatMap((c) => products.find((p) => p.category === c) ?? []);
}

function ShopSection() {
  const { bootstrap, currency, addToCart } = useApp();
  const items = pickProducts(bootstrap?.products ?? []);
  if (items.length === 0) return null;
  return (
    <section className="shop" id="shop">
      <div className="wrap">
        <header className="shop-head">
          <h2>Pianos and violins, checked before they ship</h2>
          <AppLink className="quiet" to="/store">
            See every instrument
          </AppLink>
        </header>
        <ul className="goods">
          {items.map((p) => (
            <li key={p.id}>
              <figure className="tornpic">
                <ConservatoryImage
                  src={p.images[0] ?? "/images/accessories.jpg"}
                  alt={p.name}
                  width={1344}
                  height={756}
                />
              </figure>
              <h3>{p.name}</h3>
              <p>{formatMoney(currency === "USD" ? p.priceUsd : p.priceNgn, currency)}</p>
              <button
                type="button"
                className="btn"
                disabled={p.stock <= 0}
                onClick={() => {
                  addToCart(p, 1);
                  toast.success(`Added ${p.name} to your bag.`);
                }}
              >
                {p.stock > 0 ? "Add to bag" : "Out of stock"}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
