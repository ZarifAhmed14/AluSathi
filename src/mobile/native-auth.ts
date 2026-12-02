import { Capacitor } from "@capacitor/core";
import { createClient } from "@supabase/supabase-js";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { App } from "@capacitor/app";
import { NATIVE_AUTH_REDIRECT, parseAuthLink } from "./auth-link";

// Native credentials stay in Keychain/Keystore, separate from record backups.
export const nativeAuth = Capacitor.isNativePlatform() ? createClient(
  import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { storage: {
    getItem: key => SecureStorage.getItem(key),
    setItem: (key, value) => SecureStorage.setItem(key, value),
    removeItem: key => SecureStorage.removeItem(key),
  }, storageKey: "alusathi-native-auth-v1", flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } },
) : null;

const recoveryKey = "alusathi-auth-recovery";
export function nativeRecovery(userId?: string) { return Boolean(userId && sessionStorage.getItem(recoveryKey) === userId); }
export function finishNativeRecovery() { sessionStorage.removeItem(recoveryKey); }
if (nativeAuth) nativeAuth.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" && session) sessionStorage.setItem(recoveryKey, session.user.id);
  if (event === "SIGNED_OUT") finishNativeRecovery();
});

let lastCode = "", linksStarted = false;
let linkQueue = Promise.resolve();
export function startAuthLinks() {
  if (!nativeAuth || linksStarted) return;
  linksStarted = true;
  const receive = (url: string) => {
    const link = parseAuthLink(url); if (!link) return;
    linkQueue = linkQueue.then(async () => {
      if ("code" in link && link.code === lastCode) return;
      try {
        if ("error" in link) throw new Error("auth_link_expired");
        lastCode = link.code;
        const { error } = await nativeAuth.auth.exchangeCodeForSession(link.code);
        if (error) throw error;
        sessionStorage.removeItem("alusathi-auth-link-error");
      } catch { sessionStorage.setItem("alusathi-auth-link-error", "1"); }
      window.location.replace("/account");
    }).catch(() => { /* No credentials or provider error descriptions enter logs. */ });
  };
  void App.addListener("appUrlOpen", ({ url }) => receive(url)).catch(() => {});
  void App.getLaunchUrl().then(result => { if (result?.url) receive(result.url); }).catch(() => {});
}

export async function nativeAccountRequest(action: string, body: Record<string, unknown>) {
  if (!nativeAuth) throw new Error("native_auth_unavailable");
  const auth = nativeAuth.auth;
  const email = String(body.email || ""), password = String(body.password || "");
  if (action === "session") {
    const { data, error } = await auth.getSession(); if (error) throw error;
    return { access_token: data.session?.access_token, user: data.session?.user };
  }
  if (action === "signin" || action === "signup") {
    const result = action === "signin" ? await auth.signInWithPassword({ email, password })
      : await auth.signUp({ email, password, options: { emailRedirectTo: NATIVE_AUTH_REDIRECT, data: { name: String(body.name || "") } } });
    if (result.error) throw result.error;
    return { access_token: result.data.session?.access_token, user: result.data.session?.user };
  }
  if (action === "signout") { const { error } = await auth.signOut({ scope: "local" }); if (error) throw error; return {}; }
  if (action === "recover") { const { error } = await auth.resetPasswordForEmail(email, { redirectTo: NATIVE_AUTH_REDIRECT }); if (error) throw error; return {}; }
  if (action === "magiclink") { const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: NATIVE_AUTH_REDIRECT } }); if (error) throw error; return {}; }
  if (action === "password") { const { error } = await auth.updateUser({ password }); if (error) throw error; return {}; }
  throw new Error("unsupported_auth_action");
}
