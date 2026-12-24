import { useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { Layout } from "./components/Layout.tsx";
import { AppLink, ErrorBoundary } from "./components/StudioPrimitives.tsx";
import { useApp } from "./lib/context.tsx";
import { AboutPage } from "./pages/AboutPage.tsx";
import { AcademyPage } from "./pages/AcademyPage.tsx";
import { AccountPage } from "./pages/AccountPage.tsx";
import { AdminDashboardPage } from "./pages/AdminDashboardPage.tsx";
import { CareersPage } from "./pages/CareersPage.tsx";
import { CartCheckoutPage } from "./pages/CartCheckoutPage.tsx";
import { ContactPage } from "./pages/ContactPage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { RegisterPage } from "./pages/RegisterPage.tsx";
import { StorePage } from "./pages/StorePage.tsx";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Shared Soundz Musical Consult — Online Piano & Violin Conservatory",
  "/about": "About — Shared Soundz Musical Consult",
  "/academy": "Online Academy — Shared Soundz Musical Consult",
  "/academy/register": "Enrol in Lessons — Shared Soundz Musical Consult",
  "/store": "Instrument Store — Shared Soundz Musical Consult",
  "/store/cart": "Shopping Bag & Checkout — Shared Soundz Musical Consult",
  "/careers": "Teaching Careers — Shared Soundz Musical Consult",
  "/contact": "Contact & FAQs — Shared Soundz Musical Consult",
  "/login": "Sign In — Shared Soundz Musical Consult",
  "/account": "Student Studio — Shared Soundz Musical Consult",
  "/admin": "Administration — Shared Soundz Musical Consult",
};

function NotFoundPage({ pathname }: { pathname: string }) {
  return (
    <section className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-20 md:py-28">
      <div className="max-w-lg space-y-5">
        <p className="font-data text-[13px] text-[var(--brass)]">404 · Page not found</p>
        <h1 className="font-editorial text-[clamp(36px,5vw,56px)] leading-[1.08] text-[var(--ink)]">
          We couldn’t find that room in the conservatory.
        </h1>
        <p className="text-[15px] text-[var(--ink-muted)] leading-relaxed">
          No page matches <code className="font-data text-[13px] text-[var(--ink)]">{pathname}</code>.
          Explore our live online programmes or return to the main studio.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <AppLink to="/" className="btn-primary">
            Return home
          </AppLink>
          <AppLink to="/academy" className="btn-secondary">
            Browse Academy
          </AppLink>
          <AppLink to="/store" className="btn-secondary">
            Visit Store
          </AppLink>
        </div>
      </div>
    </section>
  );
}

export function App() {
  const { path } = useApp();
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const clean = (path.split("?")[0] || "/").replace(/\/+$/, "") || "/";

  useEffect(() => {
    document.title = ROUTE_TITLES[clean] ?? "Page Not Found — Shared Soundz Musical Consult";
  }, [clean]);

  let page = <NotFoundPage pathname={clean} />;
  if (clean === "/") page = <HomePage />;
  else if (clean === "/about") page = <AboutPage />;
  else if (clean === "/academy") page = <AcademyPage />;
  else if (clean === "/academy/register") page = <RegisterPage />;
  else if (clean === "/store") page = <StorePage />;
  else if (clean === "/store/cart") page = <CartCheckoutPage />;
  else if (clean === "/careers") page = <CareersPage />;
  else if (clean === "/contact") page = <ContactPage />;
  else if (clean === "/login") page = <LoginPage />;
  else if (clean === "/account") page = <AccountPage />;
  else if (clean === "/admin") page = <AdminDashboardPage />;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <Layout>
          {page}
          <Toaster position={isMobile ? "top-center" : "bottom-left"} richColors />
        </Layout>
      </MotionConfig>
    </ErrorBoundary>
  );
}
