import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';
import { nativeAuth, nativeAccountRequest } from '@/mobile/native-auth';

let accessToken: string | null = null;
export function setAccessToken(token: string | null) { accessToken = token; }
export function getAccessToken() { return accessToken; }
const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const cloudConfigured = Boolean(key && url && /^https?:\/\//i.test(url) && URL.canParse(url));
const client = cloudConfigured ? createClient<Database>(url, key, {
  accessToken: async () => accessToken,
}) : null;
export function getSupabase() {
  if (!client) throw new Error('accounts_unavailable');
  return client;
}
export async function accountRequest(action: string, body: Record<string, unknown> = {}) {
  if (!cloudConfigured) throw new Error('accounts_unavailable');
  if (nativeAuth) return nativeAccountRequest(action, body);
  const response = await fetch(`/api/auth/${action}`, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-AluSathi-Request': '1' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'auth_failed');
  return data;
}
