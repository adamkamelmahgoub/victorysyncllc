import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AnimatePresence } from "framer-motion";
import { useEffect, lazy, Suspense } from "react";

/** Marketing pages are plain HTML files outside this app, so a link to one needs a full page load. */
const openedAt = typeof window === 'undefined' ? '' : window.location.pathname;
function PublicPageOrNotFound({ path }: { path: string }) {
  const isPublic = path !== openedAt && publicRoutes.some((route) => route.path === path);
  useEffect(() => { if (isPublic) window.location.reload(); }, [isPublic]);
  return isPublic ? null : <NotFound />;
}

function ScrollToTop() {
  const [location] = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location]);
  return null;
}

import { publicRoutes } from '../../scripts/route-manifest.mjs';

// Layout Components
import Navigation from "@/components/navigation";
import Footer from "@/components/footer";
import CmsRuntime from "@/components/cms-runtime";
import CookieConsent from "@/components/cookie-consent";

// Pages
import CustomerDashboard from "@/pages/customer-dashboard";
const NotFound = lazy(() => import("@/pages/not-found"));
const CmsPage = lazy(() => import("@/pages/cms"));


import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";

function Router() {
  const [location] = useLocation();
  const isMarketingRoute = location !== '/dashboard';

  if (location === "/cms") return <Suspense fallback={null}><CmsPage /></Suspense>;

  return (
    <div className={`${isMarketingRoute ? 'marketing-site' : ''} min-h-screen flex flex-col bg-white text-slate-900`}>
      <ScrollToTop />
      <Navigation />

      <main className="flex-1">
        <Suspense fallback={null}><AnimatePresence mode="wait">
          <Switch key={location}>
            <Route path="/dashboard" component={CustomerDashboard} />
            <Route>{() => <PublicPageOrNotFound path={location} />}</Route>
          </Switch>
        </AnimatePresence></Suspense>
        <div id="cms-blocks" />
      </main>

      <Footer />
      {isMarketingRoute && <CookieConsent />}
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
        <CmsRuntime />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
