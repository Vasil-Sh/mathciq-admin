import { lazy, Suspense, useEffect, useState } from "react";
import { hideSplashWhenReady } from "@/lib/splash";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import LoginPage from "@/pages/LoginPage";
import Payments from "@/pages/Payments";
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Admin = lazy(() => import("@/pages/Admin"));
const Bets = lazy(() => import("@/pages/Bets"));
const Matches = lazy(() => import("@/pages/Matches"));
const AuditLog = lazy(() => import("@/pages/AuditLog"));
const Banners = lazy(() => import("@/pages/Banners"));
const Settings = lazy(() => import("@/pages/Settings"));
const Support = lazy(() => import("@/pages/Support"));
const Telegram = lazy(() => import("@/pages/Telegram"));
const Predictor = lazy(() => import("@/pages/Predictor"));
const Weekly = lazy(() => import("@/pages/Weekly"));
import AdminLayout from "@/components/AdminLayout";

import NotFound from "@/pages/NotFound";
import RouteFallback from "@/components/RouteFallback";

/** Where to go after signing in: the page the session ended on, otherwise the dashboard. */
function takeReturnTo() {
  const to = sessionStorage.getItem("returnTo");
  sessionStorage.removeItem("returnTo");
  sessionStorage.removeItem("sessionEnded");
  sessionStorage.removeItem("sessionsRevokedAt");
  return to && to.startsWith("/") && !to.startsWith("/login") ? to : "/dashboard";
}

/** Phones get notifications at the top, so they never cover a sheet's buttons at the bottom. */
function useIsPhone() {
  const q = "(max-width: 767px)";
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/**
 * On a touch screen a tap leaves the notifications «hovered» (there is no pointer to leave),
 * so their timers would stay paused for good. When the finger lifts, they run again.
 */
function useTouchUnpauseToasts() {
  useEffect(() => {
    const onTouch = () => {
      document.querySelectorAll("[data-sonner-toaster]").forEach((ol) => {
        ol.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
        ol.dispatchEvent(new MouseEvent("mouseleave", { bubbles: false, relatedTarget: document.body }));
      });
    };
    const later = () => window.setTimeout(onTouch, 50);
    document.addEventListener("touchend", later, { passive: true });
    return () => document.removeEventListener("touchend", later);
  }, []);
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isVerifying } = useAuth();
  if (isVerifying) return null; // the launch screen from index.html stays up (see hideSplash)
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { isAuthenticated, isVerifying } = useAuth();
  // launch screen: off once the session is checked and the first screen's data is in
  useEffect(() => { if (!isVerifying) hideSplashWhenReady(); }, [isVerifying]);
  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to={takeReturnTo()} replace /> : <LoginPage />} />
      <Route element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<Suspense fallback={<RouteFallback label="Завантаження аналітики…" />}><Dashboard /></Suspense>} />
        <Route path="/users" element={<Suspense fallback={<RouteFallback label="Завантаження користувачів…" />}><Admin /></Suspense>} />
        <Route path="/bets" element={<Suspense fallback={<RouteFallback label="Завантаження ставок…" />}><Bets /></Suspense>} />
        <Route path="/banners" element={<Suspense fallback={<RouteFallback label="Завантаження банерів…" />}><Banners /></Suspense>} />
        <Route path="/audit" element={<Suspense fallback={<RouteFallback label="Завантаження журналу…" />}><AuditLog /></Suspense>} />
        <Route path="/settings" element={<Suspense fallback={<RouteFallback label="Завантаження налаштувань…" />}><Settings /></Suspense>} />
        <Route path="/payments" element={<Payments />} />
        <Route path="/matches" element={<Matches />} />
        <Route path="/telegram" element={<Suspense fallback={<RouteFallback label="Завантаження каналів…" />}><Telegram /></Suspense>} />
        <Route path="/predictor" element={<Suspense fallback={<RouteFallback label="Завантаження прогнозів…" />}><Predictor /></Suspense>} />
        <Route path="/weekly" element={<Suspense fallback={<RouteFallback label="Завантаження звіту…" />}><Weekly /></Suspense>} />
        <Route path="/support" element={<Suspense fallback={<RouteFallback label="Завантаження підтримки…" />}><Support /></Suspense>} />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  const phone = useIsPhone();
  useTouchUnpauseToasts();
  return (
    <AuthProvider>
      <Router>
        <AppRoutes />
        <Toaster
          position={phone ? "top-center" : "bottom-right"} theme="dark" closeButton swipeDirections={phone ? ["top", "left", "right"] : ["right", "left", "bottom"]} duration={4000} visibleToasts={3} offset={24} mobileOffset={16} style={phone ? undefined : { width: 380 }}
          icons={{
            success: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>,
            info: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 8h.01" /><path d="M11 12h1v5h1" /></svg>,
            error: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 7v6" /><path d="M12 17h.01" /></svg>,
            warning: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 7v6" /><path d="M12 17h.01" /></svg>,
          }}
          toastOptions={{
            unstyled: true,
            classNames: {
              toast: "v3-toast", title: "v3-toast-title", description: "v3-toast-desc", icon: "v3-toast-ic",
              actionButton: "v3-toast-act", cancelButton: "v3-toast-act", closeButton: "v3-toast-x",
              success: "is-ok", error: "is-err", info: "is-info", warning: "is-err",
            },
          }}
        />
      </Router>
    </AuthProvider>
  );
}
