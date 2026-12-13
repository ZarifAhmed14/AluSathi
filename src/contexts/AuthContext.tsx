import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { cloudConfigured, accountRequest, getAccessToken, setAccessToken } from '@/integrations/supabase/client';
import { disablePush } from '@/lib/push';
import { bindAccount, syncRecords, recordOwnerId } from '@/mobile/runtime';
import { nativeAuth, nativeRecovery, finishNativeRecovery } from '@/mobile/native-auth';

interface AuthContextType {
  configured: boolean; user: User | null; loading: boolean; recovering: boolean; recordOwnerId: string | undefined;
  signUp: (email: string, password: string, name: string) => Promise<{error: Error | null}>;
  signIn: (email: string, password: string) => Promise<{error: Error | null}>;
  signOut: () => Promise<void>; finishRecovery: () => void;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
const configured = cloudConfigured && import.meta.env.VITE_ENABLE_ACCOUNTS === 'true';
export function AuthProvider({ children }: {children: ReactNode}) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const refreshBusy = useRef(false);
  const sessionVersion = useRef(0);
  async function accept(data: {access_token?: string; user?: User}) {
    setRecovering(nativeRecovery(data.user?.id));
    const changed = await bindAccount(data.user?.id || null, data.access_token || null);
    setAccessToken(data.access_token || null); setUser(data.user || null);
    if (changed) {
      await syncRecords(true).catch(() => {});
      window.location.reload();
    } else void syncRecords(true).catch(() => {});
  }
  useEffect(() => {
    if (!configured) { setLoading(false); return; }
    let active = true;
    const refresh = async (initial = false) => {
      if (!navigator.onLine) { if (active) setLoading(false); return; }
      if (refreshBusy.current) return;
      refreshBusy.current = true;
      const version = sessionVersion.current;
      const code = initial ? new URLSearchParams(window.location.search).get('code') : null;
      try {
        if (code) {
          window.history.replaceState(null, '', '/account');
        }
        const data = await accountRequest(code ? 'exchange' : 'session', code ? {code} : {});
        if (code) {
          if (data.recovering && data.user?.id) sessionStorage.setItem('alusathi-auth-recovery', data.user.id);
          else finishNativeRecovery();
        }
        if (active && version === sessionVersion.current) await accept(data);
      } catch { if (code && active && version === sessionVersion.current) sessionStorage.setItem('alusathi-auth-link-error', '1'); }
      finally { refreshBusy.current = false; if (active) setLoading(false); }
    };
    refresh(true);
    const nativeSubscription = nativeAuth?.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      // Sign-in and sign-out already bind their workspace through submit/accept.
      if (event === 'TOKEN_REFRESHED') setAccessToken(session?.access_token || null);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    const interval = window.setInterval(() => refresh(), 4 * 60 * 1000);
    const online = () => refresh(); window.addEventListener('online', online);
    return () => { active = false; nativeSubscription?.data.subscription.unsubscribe(); clearInterval(interval); window.removeEventListener('online', online); };
  }, []);
  async function submit(action: string, data: Record<string, unknown>) {
    sessionVersion.current++;
    try { const response = await accountRequest(action, data); if (action === 'signin') await accept(response); return {error: null}; }
    catch (error) { return {error: error instanceof Error ? error : new Error('auth_failed')}; }
  }
  async function signOut() {
    sessionVersion.current++;
    if (user) await disablePush(user.id).catch(() => {});
    await accountRequest('signout', {access_token: getAccessToken()});
    await accept({}); finishNativeRecovery(); setRecovering(false);
  }
  return <AuthContext.Provider value={{configured, user, loading, recovering, recordOwnerId: recordOwnerId(), finishRecovery: () => {finishNativeRecovery(); setRecovering(false);},
    signIn: (email, password) => submit('signin', {email, password}),
    signUp: (email, password, name) => submit('signup', {email, password, name}), signOut}}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}
