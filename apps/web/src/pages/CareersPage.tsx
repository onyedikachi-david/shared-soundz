import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, FileText, Mic, MicOff, Upload } from "lucide-react";
import { toast } from "sonner";
import { IconSwap } from "@/components/StudioPrimitives.tsx";
import { apiFetch } from "@/lib/api.ts";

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
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-10 md:py-14 space-y-14">
      {/* Compact Editorial Intro */}
      <section className="space-y-4 max-w-3xl">
        <p className="text-[13.5px] font-medium text-[var(--brass)]">
          Teaching Careers · Remote Faculty
        </p>
        <h1 className="font-editorial text-[clamp(36px,4.5vw,56px)] leading-[1.08] text-[var(--ink)]">
          Teach piano, violin, and music theory online.
        </h1>
        <p className="text-[16px] text-[var(--ink-muted)] leading-relaxed">
          We hire qualified educators who combine conservatory technique with clear, encouraging
          one-on-one instruction for students across Nigeria, the UK, North America, and Europe.
        </p>
      </section>

      {/* Hairline 4-Column Role & Compensation Overview */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-[var(--line)] divide-y sm:divide-y-0 lg:divide-x divide-[var(--line)]">
        {[
          {
            title: "Open Roles",
            items: [
              "Online Piano Teacher (Beginner–Advanced)",
              "Online Violin Teacher (Beginner–Grade 8)",
              "Music Theory & ABRSM / MUSON Coach",
              "Flexible part-time or full-time remote load",
            ],
          },
          {
            title: "Engagement & Pay",
            items: [
              "Per-session teaching rate paid monthly in NGN or USD",
              "Set your own weekly availability across WAT, GMT, or EST",
              "Consistent 12-week student allocations",
              "Lesson scheduling and billing handled by admissions",
            ],
          },
          {
            title: "Qualifications",
            items: [
              "Music degree or ABRSM / MUSON / Trinity grade",
              "Demonstrated private or online teaching record",
              "Reliable internet and clear overhead/studio camera",
              "Punctual attendance and written weekly notes",
            ],
          },
          {
            title: "Hiring Process",
            items: [
              "Submit credentials, biography, and CV below",
              "Receive email confirmation immediately",
              "Shortlisted educators teach a 20-minute demo lesson",
              "Faculty onboarding and student matching",
            ],
          },
        ].map((col) => (
          <div key={col.title} className="py-7 lg:px-6 first:lg:pl-0 last:lg:pr-0 space-y-3">
            <h2 className="font-editorial text-[22px] text-[var(--ink)]">{col.title}</h2>
            <ul className="space-y-1.5 text-[13.5px] text-[var(--ink-muted)] leading-snug list-disc pl-4">
              {col.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {/* Application Form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[var(--brass)]">Educator Application</p>
            <h2 className="font-editorial text-[32px] leading-[1.1] text-[var(--ink)]">
              Apply to join faculty.
            </h2>
            <p className="text-[14.5px] text-[var(--ink-muted)] leading-relaxed">
              Every submission is reviewed by our Faculty Lead. Attach your CV in PDF, DOC, or DOCX
              format (up to 10 MB) and optionally include a playing or teaching clip.
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--stage)] text-[var(--ink-on-dark)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--champagne)]">
                Studio Microphone Check
              </span>
              <button
                type="button"
                aria-pressed={micActive}
                onClick={() => void toggleMicCheck()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/12 hover:bg-white/20 px-3 py-1.5 text-[12px] font-medium text-white transition-colors cursor-pointer"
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
            <p className="text-[12px] text-[var(--ink-on-dark-muted)]">
              {micActive
                ? "Speak or play a note — bar movement confirms your studio microphone is picking up audio."
                : "Optional check to confirm your teaching microphone works before your demo lesson."}
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 md:p-9">
          {submittedMsg ? (
            <div className="py-10 text-center space-y-4 max-w-md mx-auto">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--status-ok-soft)] text-[var(--status-ok)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="font-editorial text-[30px] text-[var(--ink)]">
                Application Received
              </h3>
              <p className="text-[14.5px] text-[var(--ink-muted)] leading-relaxed">
                {submittedMsg}
              </p>
              <button type="button" onClick={resetForm} className="btn-secondary">
                Submit Another Application
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
              <fieldset className="space-y-4">
                <legend className="text-[14px] font-semibold text-[var(--ink)]">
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
                <legend className="text-[14px] font-semibold text-[var(--ink)]">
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
                    <span className="block text-[13px] font-medium text-[var(--ink)]">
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
                      <span className="truncate text-[13.5px] text-[var(--ink-2)]">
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
      </section>
    </div>
  );
}

function FormLabel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[13px] font-medium text-[var(--ink)]">{label}</span>
      {children}
    </label>
  );
}
