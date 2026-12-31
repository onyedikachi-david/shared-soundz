import { useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { Layout } from "./components/Layout.tsx";
import { PageHero } from "./components/Paper.tsx";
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
import { TeachPage } from "./pages/TeachPage.tsx";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Shared Soundz Musical Consult — Online Piano & Violin Lessons",
  "/about": "About — Shared Soundz Musical Consult",
  "/academy": "Online Academy — Shared Soundz Musical Consult",
  "/academy/register": "Enrol in Lessons — Shared Soundz Musical Consult",
  "/store": "Instrument Store — Shared Soundz Musical Consult",
  "/store/cart": "Shopping Bag & Checkout — Shared Soundz Musical Consult",
  "/careers": "Teaching Careers — Shared Soundz Musical Consult",
  "/contact": "Contact & FAQs — Shared Soundz Musical Consult",
  "/login": "Sign In — Shared Soundz Musical Consult",
  "/account": "Student Studio — Shared Soundz Musical Consult",
  "/teach": "Teacher Dashboard — Shared Soundz Musical Consult",
  "/admin": "Administration — Shared Soundz Musical Consult",
};

function NotFoundPage({ pathname }: { pathname: string }) {
  return (
    <PageHero
      tone="coral"
      title="Wrong note"
      lead={
        <>
          There is no page at <span className="break-all">{pathname}</span>. Try one of these.
        </>
      }
      actions={
        <>
          <AppLink to="/" className="btn-primary">
            Go home
          </AppLink>
          <AppLink to="/academy" className="btn-secondary">
            See courses
          </AppLink>
          <AppLink to="/store" className="btn-secondary">
            Visit the store
          </AppLink>
        </>
      }
    />
  );
}

export function App() {
  const { path, bootstrap } = useApp();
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
  else if (clean === "/teach") page = <TeachPage />;
  else if (clean === "/admin") page = <AdminDashboardPage />;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        {bootstrap?.testSite && (
          <p className="bg-[var(--stage)] px-4 py-2 text-center text-[15px] font-semibold text-[var(--ink-on-dark)]">
            <meta name="robots" content="noindex" />
            Test site. The people and payments here are not real.
          </p>
        )}
        <Layout>
          {page}
          <Toaster position={isMobile ? "top-center" : "bottom-left"} richColors />
        </Layout>
      </MotionConfig>
    </ErrorBoundary>
  );
}
