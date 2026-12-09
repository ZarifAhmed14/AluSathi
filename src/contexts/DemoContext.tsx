import { createContext, useContext, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Leaf, Truck, ShieldCheck } from 'lucide-react';
import { useLanguage } from './LanguageContext';
import { initializeFarmerAccount } from '@/lib/farmer-profile';

const DemoContext = createContext({ demo: false, setDemo: (_value: boolean) => {} });
export function DemoProvider({ children }: { children: ReactNode }) {
  const [demo, update] = useState(() => {
    try { const active = sessionStorage.getItem('alusathi-demo') === 'true'; if (active) initializeFarmerAccount(); return active; } catch { return false; }
  });
  function setDemo(value: boolean) {
    if (value) initializeFarmerAccount();
    try { sessionStorage.setItem('alusathi-demo', String(value)); sessionStorage.setItem('alusathi-role', value ? 'farmer' : ''); } catch { /* In-memory session still works. */ }
    update(value);
  }
  return <DemoContext.Provider value={{ demo, setDemo }}>{children}</DemoContext.Provider>;
}
export const useDemo = () => useContext(DemoContext);

export function DemoEntry() {
  const { setDemo } = useDemo();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const { state } = useLocation();
  const farmerHash = typeof state?.farmerHash === 'string' && /^#[a-z-]+$/.test(state.farmerHash) ? state.farmerHash : '#photos';
  const bn = language === 'bn';
  return <main className={`account-page ${bn ? 'font-bangla' : ''}`}><section className="account-card">
    <Link to="/" className="text-button"><ArrowLeft size={18} />{bn ? 'মূল পাতায় ফিরুন' : 'Back to home'}</Link>
    <span className="brand-mark"><Leaf /></span>
    <p className="section-kicker">{bn ? 'আলুসাথী · কাজ বেছে নিন' : 'ALUSATHI · CHOOSE YOUR ROLE'}</p>
    <h1>{bn ? 'আপনি কী কাজ করেন?' : 'Choose your role'}</h1>
    <p>{bn ? 'কৃষক, ক্রেতা বা অ্যাডমিন হিসেবে ঢুকুন।' : 'Enter as a farmer, buyer or admin.'}</p>
    <button className="main-button" onClick={() => { setDemo(true); navigate({ pathname: '/farmer', hash: farmerHash }, { replace: true }); }}><Leaf size={22} />{bn ? 'কৃষক হিসেবে ঢুকুন' : 'Enter as farmer'}</button>
    <a className="main-button" href="/marketplace/buyer.html" onClick={() => { try { sessionStorage.setItem('alusathi-role', 'buyer'); sessionStorage.setItem('alusathi-demo', 'false'); } catch { /* Session remains usable in this tab. */ } }}><Truck size={22} />{bn ? 'ক্রেতা হিসেবে ঢুকুন' : 'Enter as buyer'}</a>
    <Link className="main-button" to="/admin"><ShieldCheck size={22}/>{bn ? 'অ্যাডমিন হিসেবে ঢুকুন' : 'Enter as admin'}</Link>
  </section></main>;
}
