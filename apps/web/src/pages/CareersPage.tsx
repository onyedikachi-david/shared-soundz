import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, FileText, Mic, MicOff, Upload } from "lucide-react";
import { toast } from "sonner";
import { Collage, PageHero } from "@/components/Paper.tsx";
import { AppLink, IconSwap } from "@/components/StudioPrimitives.tsx";
import { apiFetch } from "@/lib/api.ts";

const ROLE_NOTES = [
  {
    title: "Who we need",
    items: [
      "Piano teachers, beginner to advanced",
      "Violin teachers, beginner to Grade 8",
      "Music theory and ABRSM or MUSON coaches",
    ],
  },
  {
    title: "How it works",
    items: [
      "Paid per lesson, monthly, in naira or dollars",
      "You choose your hours, and families book you inside them",
      "Part-time or full-time, with billing handled for you",
    ],
  },
  {
    title: "What you bring",
    items: [
      "A music degree, or an ABRSM, MUSON or Trinity grade",
      "Experience teaching privately or online",
      "Reliable internet and a camera that shows your hands",
    ],
  },
  {
    title: "What happens next",
    items: [
      "Create a teacher account and fill in your profile and times",
      "We check it and email you",
      "Families book you, and you withdraw your pay each month",
    ],
  },
];

export function CareersPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [instrumentSpecialisation, setInstrumentSpecialisation] = useState("");
  const [teachingExperience, setTeachingExperience] = useState("");
  const [educationalQualifications, setEducationalQualifications] = useState("");
  const [musicCertifications, setMusicCertifications] = useState("");
  const [biography, setBiography] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [draggingCv, setDraggingCv] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const stopMicCheck = useCallback(() => {
    if (micRafRef.current !== null) {
      window.cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    micStreamRef.current = null;
    if (micCtxRef.current && micCtxRef.current.state !== "closed") {
      void micCtxRef.current.close().catch(() => {});
    }
    micCtxRef.current = null;
    setMicActive(false);
    setMicLevel(0);
  }, []);

  useEffect(() => () => stopMicCheck(), [stopMicCheck]);

  const toggleMicCheck = async () => {
    if (micActive) {
      stopMicCheck();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let lastUpdate = 0;

      setMicActive(true);
      const loop = (now: number) => {
        if (!micStreamRef.current) return;
        const interval = reduced ? 250 : 60;
        if (now - lastUpdate >= interval) {
          lastUpdate = now;
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((s, v) => s + v, 0) / data.length;
          setMicLevel(Math.min(100, Math.round((avg / 90) * 100)));
        }
        micRafRef.current = window.requestAnimationFrame(loop);
      };
      micRafRef.current = window.requestAnimationFrame(loop);
    } catch {
      toast.info("Microphone access was declined. You can still submit your application below.");
    }
  };

  const resetForm = () => {
    setSubmittedMsg(null);
    setFullName("");
    setEmail("");
    setPhone("");
    setCountry("");
    setInstrumentSpecialisation("");
    setTeachingExperience("");
    setEducationalQualifications("");
    setMusicCertifications("");
    setBiography("");
    setPortfolioUrl("");
    setCvFile(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cvFile) {
      toast.error("Please attach your CV (PDF, DOC, or DOCX).");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("fullName", fullName);
      formData.append("email", email);
      formData.append("phone", phone);
      formData.append("country", country);
      formData.append("instrumentSpecialisation", instrumentSpecialisation);
      formData.append("teachingExperience", teachingExperience);
      formData.append("educationalQualifications", educationalQualifications);
      formData.append("musicCertifications", musicCertifications);
      formData.append("biography", biography);
      if (portfolioUrl.trim()) formData.append("portfolioUrl", portfolioUrl.trim());
      formData.append("cv", cvFile);

      const res = await apiFetch<{ ok: boolean; message: string }>("/api/careers/applications", {
        method: "POST",
        body: formData,
      });
      setSubmittedMsg(res.message);
      toast.success("Application received. An acknowledgement email has been sent.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit application.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHero
        tone="sugar"
        title="Teach from your own front room"
        lead="We hire piano, violin and music theory teachers to give live lessons online."
        actions={
          <>
            <AppLink to="/login?mode=register&as=teacher" className="btn-primary">
              Create a teacher account
            </AppLink>
            <a href="#apply" className="textlink">
              Or send us your CV
            </a>
          </>
        }
        aside={
          <Collage
            src="/images/violin-lessons.jpg"
            alt="A violin teacher demonstrating a phrase"
            mats={["pear", "coral"]}
          />
        }
      />

      <section className="wrap-page py-16 md:py-24 grid gap-x-16 gap-y-12 md:grid-cols-2">
        {ROLE_NOTES.map((n) => (
          <div key={n.title} className="space-y-4 border-t-2 border-[var(--ink)] pt-5">
            <h2 className="h-block">{n.title}</h2>
            <ul className="ticks text-[17px] text-[var(--ink-2)]">
              {n.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {/* Application Form */}
      <section id="apply" className="pband tone-blue scroll-mt-20">
        <div className="wrap-page grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          <div className="space-y-2">
            <h2 className="h-section">Tell us how you teach</h2>
            <p className="text-[17px] leading-relaxed">
              Attach your CV as a PDF or Word file, up to 4 MB. A link to a clip of you playing or
              teaching helps too.
            </p>
          </div>

          <div className="rounded-[20px] bg-[var(--stage)] text-[var(--ink-on-dark)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-medium text-[var(--champagne)]">
                Check your microphone
              </span>
              <button
                type="button"
                aria-pressed={micActive}
                onClick={() => void toggleMicCheck()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/12 hover:bg-white/20 px-3 py-1.5 text-[14px] font-medium text-white transition-colors cursor-pointer"
              >
                <IconSwap swapKey={micActive ? "off" : "on"}>
                  {micActive ? (
                    <MicOff className="h-3.5 w-3.5" strokeWidth={2} />
                  ) : (
                    <Mic className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                </IconSwap>
                {micActive ? "Stop Mic" : "Test Mic"}
              </button>
            </div>
            <div
              role="meter"
              aria-label="Microphone input level"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={micLevel}
              className="h-2 rounded-full bg-white/15 overflow-hidden"
            >
              <div
                className="h-full w-full origin-left bg-[var(--champagne)] transition-transform duration-75"
                style={{ transform: `scaleX(${micLevel / 100})` }}
              />
            </div>
            <p className="text-[14px] text-[var(--ink-on-dark-muted)]">
              {micActive
                ? "Speak or play a note — bar movement confirms your studio microphone is picking up audio."
                : "Optional check to confirm your teaching microphone works before your demo lesson."}
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 card text-[var(--ink)] p-6 md:p-10">
          {submittedMsg ? (
            <div className="py-10 text-center space-y-4 max-w-md mx-auto">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-ok-soft)] text-[var(--status-ok)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="font-editorial text-[30px] text-[var(--ink)]">
                Application Received
              </h3>
              <p className="text-[16px] text-[var(--ink-muted)] leading-relaxed">
                {submittedMsg}
              </p>
              <button type="button" onClick={resetForm} className="btn-secondary">
                Submit Another Application
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
              <fieldset className="space-y-4">
                <legend className="text-[15.5px] font-semibold text-[var(--ink)]">
                  Contact &amp; Location
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormLabel label="Full Name *">
                    <input
                      required
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full legal name"
                      className="conservatory-input"
                    />
                  </FormLabel>
                  <FormLabel label="Email Address *">
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="educator@example.com"
                      className="conservatory-input"
                    />
                  </FormLabel>
                  <FormLabel label="Phone / WhatsApp *">
                    <input
                      required
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+234 801 234 5678 or +44..."
                      className="conservatory-input"
                    />
                  </FormLabel>
                  <FormLabel label="Country of Residence *">
                    <input
                      required
                      autoComplete="country-name"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="Nigeria, United Kingdom, Canada…"
                      className="conservatory-input"
                    />
                  </FormLabel>
                </div>
              </fieldset>

              <fieldset className="space-y-4 pt-4 border-t border-[var(--line)]">
                <legend className="text-[15.5px] font-semibold text-[var(--ink)]">
                  Qualifications &amp; Background
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormLabel label="Instrument Specialisation *">
                    <input
                      required
                      value={instrumentSpecialisation}
                      onChange={(e) => setInstrumentSpecialisation(e.target.value)}
                      placeholder="e.g. Piano (Classical & Contemporary), Violin"
                      className="conservatory-input"
                    />
                  </FormLabel>
                  <FormLabel label="Teaching Experience *">
                    <input
                      required
                      value={teachingExperience}
                      onChange={(e) => setTeachingExperience(e.target.value)}
                      placeholder="e.g. 5 years private & online instruction"
                      className="conservatory-input"
                    />
                  </FormLabel>
                  <FormLabel label="Educational Qualifications *">
                    <input
                      required
                      value={educationalQualifications}
                      onChange={(e) => setEducationalQualifications(e.target.value)}
                      placeholder="e.g. B.A. Music, University of Lagos"
                      className="conservatory-input"
                    />
                  </FormLabel>
                  <FormLabel label="Music Certifications *">
                    <input
                      required
                      value={musicCertifications}
                      onChange={(e) => setMusicCertifications(e.target.value)}
                      placeholder="e.g. ABRSM Grade 8, MUSON Diploma"
                      className="conservatory-input"
                    />
                  </FormLabel>
                </div>

                <FormLabel label="Teaching Biography *">
                  <textarea
                    required
                    minLength={20}
                    rows={4}
                    value={biography}
                    onChange={(e) => setBiography(e.target.value)}
                    placeholder="Share your teaching approach, repertoire strengths, and student outcomes…"
                    className="conservatory-input min-h-[110px]"
                  />
                </FormLabel>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormLabel label="Demo Video / Portfolio URL (Optional)">
                    <input
                      type="url"
                      value={portfolioUrl}
                      onChange={(e) => setPortfolioUrl(e.target.value)}
                      placeholder="https://youtube.com/..."
                      className="conservatory-input"
                    />
                  </FormLabel>

                  <div className="space-y-1.5">
                    <span className="block text-[14.5px] font-medium text-[var(--ink)]">
                      Upload CV (PDF/DOC/DOCX) *
                    </span>
                    <label
                      htmlFor="careers-cv-upload"
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDraggingCv(true);
                      }}
                      onDragLeave={() => setDraggingCv(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDraggingCv(false);
                        const f = e.dataTransfer.files?.[0];
                        if (f) setCvFile(f);
                      }}
                      className={`relative flex items-center gap-3 min-h-[44px] rounded-xl border border-dashed px-3.5 py-2 cursor-pointer transition-colors focus-within:outline-2 focus-within:outline-[var(--accent)] focus-within:outline-offset-2 ${
                        draggingCv
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "border-[var(--line-strong)] bg-[var(--canvas)] hover:border-[var(--accent)]"
                      }`}
                    >
                      {cvFile ? (
                        <FileText className="h-4 w-4 text-[var(--accent)] shrink-0" />
                      ) : (
                        <Upload className="h-4 w-4 text-[var(--brass)] shrink-0" />
                      )}
                      <span className="truncate text-[15px] text-[var(--ink-2)]">
                        {cvFile
                          ? cvFile.name
                          : draggingCv
                            ? "Drop CV file here…"
                            : "Choose or drop CV file…"}
                      </span>
                      <input
                        id="careers-cv-upload"
                        type="file"
                        accept=".pdf,.doc,.docx"
                        className="sr-only"
                        onChange={(e) => setCvFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                  </div>
                </div>
              </fieldset>

              <div className="pt-2">
                <button type="submit" disabled={submitting} className="btn-primary">
                  {submitting ? "Submitting Application…" : "Submit Application"}
                </button>
              </div>
            </form>
          )}
        </div>
        </div>
      </section>
    </>
  );
}

function FormLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[14.5px] font-medium text-[var(--ink)]">{label}</span>
      {children}
    </label>
  );
}
