import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Leaf, ArrowLeft, ShieldCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { accountRequest, getAccessToken } from "@/integrations/supabase/client";

export default function Auth({ register = false }: { register?: boolean }) {
  const { user, signIn, signUp, configured, recovering, finishRecovery, loading } = useAuth();
  const { language, setLanguage } = useLanguage();
  const bn = language === "bn";
  const navigate = useNavigate();
  const destination = new URLSearchParams(location.search).get("next") === "transactions" ? "/transactions" : "/farmer#photos";
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  useEffect(() => {
    if (loading || !sessionStorage.getItem("alusathi-auth-link-error")) return;
    sessionStorage.removeItem("alusathi-auth-link-error");
    setMessage({ text: bn ? "লিংকটির মেয়াদ শেষ বা এটি আগে ব্যবহার করা হয়েছে। নতুন লিংক নিন।" : "This link has expired or was already used. Request a new link.", error: true });
  }, [loading, bn]);
  useEffect(() => { if (user && !recovering) navigate(destination, { replace: true }); }, [user, recovering, navigate, destination]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading || !configured) return;
    setMessage(null); setBusy(true);
    const form = event.currentTarget;
    const fields = new FormData(form);
    try {
      const email = String(fields.get("email")).trim();
      const password = String(fields.get("password"));
      if (recovering) { await accountRequest("password", {password, access_token: getAccessToken()}); finishRecovery(); navigate("/farmer#photos"); return; }
      if (reset) { await accountRequest("recover", {email}); setMessage({ text: bn ? "এই ইমেইলে অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক যাবে।" : "If this email has an account, a password-reset link will be sent.", error: false }); return; }
      const name = String(fields.get("name") || "").trim();
      if (register && !name) { setMessage({ text: bn ? "আপনার নাম লিখুন।" : "Enter your name.", error: true }); return; }
      const response = register ? await signUp(email, password, name) : await signIn(email, password);
      if (response.error) setMessage({ text: register
        ? (bn ? "অ্যাকাউন্ট খোলা যায়নি। তথ্য ও ইন্টারনেট দেখে আবার চেষ্টা করুন।" : "Could not create your account. Check your details and connection, then retry.")
        : (bn ? "লগইন হয়নি। ইমেইল ও পাসওয়ার্ড দেখুন। নতুন অ্যাকাউন্ট হলে আগে ইমেইলের লিংক খুলুন।" : "Could not log in. Check your email and password. For a new account, open the email confirmation link first."), error: true });
      else if (register) { form.reset(); setShowPassword(false); setMessage({ text: bn ? "ইমেইল দেখুন। পাঠানো লিংক খুলে অ্যাকাউন্ট চালু করুন, তারপর লগইন করুন।" : "Check your email. Open the confirmation link, then log in.", error: false }); }
      else navigate(destination);
    } catch { setMessage({ text: bn ? "সংযোগ পাওয়া যায়নি। ইন্টারনেট চালু করে আবার চেষ্টা করুন।" : "Could not connect. Check your internet connection and retry.", error: true }); }
    finally { setBusy(false); }
  }
  return <main className={`account-page ${bn ? "font-bangla" : ""}`}><section className="account-card">
    <div className="account-topbar"><Link to="/" className="text-button"><ArrowLeft size={18} aria-hidden="true" />{bn ? "মূল পাতায় ফিরুন" : "Back to home"}</Link><button type="button" onClick={() => setLanguage(bn ? "en" : "bn")}>{bn ? "EN" : "বাংলা"}</button></div>
    <div className="account-brand"><span className="brand-mark"><Leaf aria-hidden="true" /></span><p className="section-kicker">{bn ? "আলুসাথী" : "AluSathi"}</p></div>
    <div><h1>{recovering ? (bn ? "নতুন পাসওয়ার্ড দিন" : "Choose a new password") : reset ? (bn ? "পাসওয়ার্ড বদলান" : "Reset your password") : register ? (bn ? "নতুন অ্যাকাউন্ট খুলুন" : "Create your account") : (bn ? "অ্যাকাউন্টে লগইন করুন" : "Log in to your account")}</h1>
    <p className="account-intro">{reset ? (bn ? "আপনার অ্যাকাউন্টের ইমেইল লিখুন।" : "Enter the email you used for your account.") : recovering ? (bn ? "অন্তত ৮ অক্ষরের নতুন পাসওয়ার্ড দিন।" : "Choose a new password with at least 8 characters.") : register ? (bn ? "খাতা ফোনে রাখুন। অনলাইনে মিলিয়ে অন্য ফোনেও খুলুন।" : "Keep your notebook on this device and sync it to use on another phone.") : (bn ? "আপনার আগের খাতা খুলতে ইমেইল ও পাসওয়ার্ড দিন।" : "Enter your email and password to open your saved notebook.")}</p></div>
    {!configured && <p className="tool-notice" role="status">{bn ? "অ্যাকাউন্ট সেবা এখন পাওয়া যাচ্ছে না। লগইন ছাড়াই অন্য কাজগুলো করতে পারেন।" : "Account services are unavailable. You can continue using the other features without logging in."}</p>}
    <form onSubmit={submit} className="tool-form" aria-busy={busy}>
      {register && !recovering && <label>{bn ? "আপনার নাম" : "Your name"}<input name="name" autoComplete="name" required maxLength={80} /></label>}
      {!recovering && <label>{bn ? "ইমেইল" : "Email"}<input name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder="name@example.com" required maxLength={254} /></label>}
      {!reset && <div className="account-password-field"><label htmlFor="account-password">{recovering ? (bn ? "নতুন পাসওয়ার্ড" : "New password") : (bn ? "পাসওয়ার্ড" : "Password")}</label><div className="account-password-input"><input id="account-password" name="password" type={showPassword ? "text" : "password"} autoComplete={register || recovering ? "new-password" : "current-password"} minLength={register || recovering ? 8 : 1} maxLength={128} aria-describedby={register ? "password-hint" : undefined} required /><button type="button" aria-pressed={showPassword} aria-label={showPassword ? (bn ? "পাসওয়ার্ড লুকান" : "Hide password") : (bn ? "পাসওয়ার্ড দেখান" : "Show password")} onClick={() => setShowPassword(!showPassword)}>{showPassword ? (bn ? "লুকান" : "Hide") : (bn ? "দেখুন" : "Show")}</button></div></div>}
      {register && <small id="password-hint">{bn ? "অন্তত ৮ অক্ষর দিন।" : "Use at least 8 characters."}</small>}
      <button className="main-button" disabled={busy || loading || !configured}>{busy ? (bn ? "অপেক্ষা করুন…" : "Please wait…") : recovering ? (bn ? "পাসওয়ার্ড বদলান" : "Update password") : reset ? (bn ? "লিংক পাঠান" : "Send reset link") : register ? (bn ? "অ্যাকাউন্ট খুলুন" : "Create account") : (bn ? "লগইন করুন" : "Log in")}</button>
      {message && <p className={message.error ? "account-error" : "account-success"} role={message.error ? "alert" : "status"}>{message.text}</p>}
    </form>{!recovering && <Link className="text-button account-switch" to={register ? "/account" : "/signup"}>{register ? (bn ? "অ্যাকাউন্ট আছে? লগইন করুন" : "Already have an account? Log in") : (bn ? "নতুন অ্যাকাউন্ট খুলুন" : "Create a new account")}</Link>}
    {!register && !recovering && <button className="text-button" onClick={() => {setReset(!reset); setMessage(null); setShowPassword(false);}}>{reset ? (bn ? "লগইনে ফিরুন" : "Back to login") : (bn ? "পাসওয়ার্ড ভুলে গেছেন?" : "Forgot password?")}</button>}
    <small className="account-privacy"><ShieldCheck size={16} />{bn ? "আপনার খাতা শুধু আপনার জন্য।" : "Your Khata is only for you."}</small>
  </section></main>;
}
