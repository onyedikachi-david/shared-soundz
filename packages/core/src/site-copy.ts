/**
 * Wording that new sites start with. Pages show their own copy while a setting still holds
 * exactly this, and the owner's wording as soon as it is edited.
 */
export const ORIGINAL_SITE_COPY = {
  heroSubheadline:
    "Live 1-on-1 conservatory-grade online lessons, technician-vetted instruments delivered across Nigeria & the diaspora, and a home for exceptional music educators.",
  aboutHeading: "Built for musical excellence across Nigeria and the global diaspora.",
  aboutBody:
    "Shared Soundz Musical Consult bridges disciplined musical pedagogy with accessible digital delivery. Whether you are taking your first note on a digital keyboard in Lagos, preparing for an ABRSM violin grade in London, equipping your home studio, or joining our faculty of educators, every detail is designed around clarity, artistry, and measurable progress.",
} as const;

/** The owner's wording for a setting, or the page's own copy if it was never edited. */
export function siteCopy(
  settings: Record<string, string>,
  key: keyof typeof ORIGINAL_SITE_COPY,
  pageCopy: string,
): string {
  const saved = settings[key]?.trim();
  return saved && saved !== ORIGINAL_SITE_COPY[key] ? saved : pageCopy;
}
