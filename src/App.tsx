import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect } from "react";
import { LanguageProvider, useLanguage } from "@/contexts/LanguageContext";
import Index from "@/pages/Index";
import NotFound from "@/pages/NotFound";
import PotatoLifeCycle from "@/pages/PotatoLifeCycle";
import ColdStoragePage from "@/pages/ColdStoragePage";
import SellingPreparationDetails from "@/pages/SellingPreparationDetails";
import { DemoProvider, DemoEntry } from "@/contexts/DemoContext";
import { AuthProvider } from "@/contexts/AuthContext";
import Auth from "@/pages/Auth";
import SupportPage from "@/pages/SupportPage";
import AboutPage from "@/pages/AboutPage";
import PolicyPage from "@/pages/PolicyPage";
import Footer from "@/components/Footer";
import Admin from "@/pages/Admin";
import AgentMailbox from "@/pages/AgentMailbox";
import AgentTheatre from "@/pages/AgentTheatre";
import Agent03Admin from "@/pages/Agent03Admin";

const Evidence = lazy(() => import("./evidence/Evidence"));
const Transactions = lazy(() => import("@/pages/Transactions"));

function PageTitle() {
  const { pathname } = useLocation();
  const { language } = useLanguage();
  useEffect(() => {
    const titles: Record<string, [string, string]> = {
      "/": ["আলুসাথী — বাংলাদেশের আলুচাষির ডিজিটাল সাথী", "AluSathi — Practical help for potato farmers"],
      "/farmer": ["আমার পাতা — আলুসাথী", "Farmer dashboard — AluSathi"],
      "/auth": ["কৃষক নাকি ক্রেতা — আলুসাথী", "Farmer or buyer — AluSathi"],
      "/transactions": ["লেনদেন — আলুসাথী", "Transactions — AluSathi"],
      "/account": ["আমার অ্যাকাউন্ট — আলুসাথী", "My account — AluSathi"],
      "/signup": ["নতুন অ্যাকাউন্ট — আলুসাথী", "Create an account — AluSathi"],
      "/admin": ["অ্যাডমিন — আলুসাথী", "Admin operations — AluSathi"],
      "/contact": ["যোগাযোগ — আলুসাথী", "Contact — AluSathi"],
      "/about": ["আমাদের প্রকল্প — আলুসাথী", "Our Project — AluSathi"],
      "/privacy": ["তথ্য সুরক্ষা — আলুসাথী", "Privacy — AluSathi"],
      "/terms": ["ব্যবহারের শর্ত — আলুসাথী", "Terms of Use — AluSathi"],
      "/help": ["সহায়তা কেন্দ্র — আলুসাথী", "Help Center — AluSathi"],
      "/life-cycle": ["আলুর জীবন — আলুসাথী", "Potato life cycle — AluSathi"],
      "/selling-preparation": ["বিক্রির প্রস্তুতি — আলুসাথী", "Prepare to sell — AluSathi"],
      "/selling-preparation/details": ["পথ ও গাড়ি — আলুসাথী", "Route and transport — AluSathi"],
    };
    document.title = titles[pathname]?.[language === "bn" ? 0 : 1] || "AluSathi";
  }, [pathname, language]);
  return null;
}

function AppFooter() {
  const { pathname } = useLocation();
  return pathname === "/agent-theatre" ? null : <Footer />;
}

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider><DemoProvider><BrowserRouter>
        <PageTitle />
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/farmer" element={<Index farmerHome />} />
          <Route path="/auth" element={<DemoEntry />} />
          <Route path="/account" element={<Auth key="signin" />} />
          <Route path="/signup" element={<Auth key="signup" register />} />
          <Route path="/transactions" element={<Suspense fallback={<p role="status">লোড হচ্ছে… / Loading…</p>}><Transactions /></Suspense>} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/agent-mailbox" element={<AgentMailbox />} />
          <Route path="/agent-theatre" element={<AgentTheatre />} />
          <Route path="/admin/agents" element={<Agent03Admin />} />
          <Route path="/contact" element={<SupportPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PolicyPage />} />
          <Route path="/terms" element={<PolicyPage terms />} />
          <Route path="/help" element={<SupportPage help />} />
          <Route path="/life-cycle" element={<PotatoLifeCycle />} />
          <Route path="/selling-preparation" element={<ColdStoragePage />} />
          <Route path="/selling-preparation/details" element={<SellingPreparationDetails />} />
          <Route path="/cold-storage" element={<Navigate to="/selling-preparation" replace />} />
          {"evidence demo architecture ai evaluation impact business security data documentation".split(" ").map(id => <Route key={id} path={"/"+id} element={<Suspense fallback={<p role="status">লোড হচ্ছে… / Loading…</p>}><Evidence key={id} id={id} /></Suspense>} />)}
          <Route path="*" element={<NotFound />} />
        </Routes>
        <AppFooter />
      </BrowserRouter></DemoProvider></AuthProvider>
    </LanguageProvider>
  );
}
