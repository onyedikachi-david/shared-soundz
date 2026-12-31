import type { ReactNode } from "react";
import { AppLink, BrandMark } from "@/components/StudioPrimitives.tsx";
import { useApp } from "@/lib/context.tsx";

/** The bar above the signed-in pages of students and teachers. */
export function PortalHeader({ label, children }: { label: string; children?: ReactNode }) {
  const { logout } = useApp();
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-[var(--stage)] focus:px-4 focus:py-2.5 focus:text-[14.5px] focus:font-medium focus:text-[var(--ink-on-dark)]"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-40 bg-[var(--pear)]">
        <div className="wrap-page h-16 flex items-center justify-between gap-3">
          <AppLink to="/" aria-label="Shared Soundz" className="inline-flex items-center gap-2.5 min-w-0">
            <BrandMark size={28} />
            <span className="hidden sm:inline font-editorial text-[24px] whitespace-nowrap">
              Shared Soundz
            </span>
          </AppLink>
          <nav aria-label={label} className="flex items-center gap-x-4 sm:gap-x-6 text-[16px]">
            {children}
            <button type="button" onClick={() => void logout()} className="textlink whitespace-nowrap">
              Sign out
            </button>
          </nav>
        </div>
      </header>
    </>
  );
}
