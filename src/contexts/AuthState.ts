import { createContext, useContext } from "react";
import type { User } from '@supabase/supabase-js';
interface AuthContextType {
  configured: boolean; user: User | null; loading: boolean; recovering: boolean; recordOwnerId: string | undefined;
  signUp: (email: string, password: string, name: string) => Promise<{error: Error | null}>;
  signIn: (email: string, password: string) => Promise<{error: Error | null}>;
  signOut: () => Promise<void>; finishRecovery: () => void;
}
export const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider missing');
  return value;
}
