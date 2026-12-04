import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { ApiError, apiGet, apiPost, getToken, setToken, User } from './api';
import { AppState } from 'react-native';
import { onRulesReviewRequired } from './rules';

type AuthCtx = {
  user: User | null | undefined; // undefined = loading, null = logged out
  signIn: (email: string, password: string) => Promise<User>;
  signUp: (email: string, password: string, name: string, role: 'client' | 'trainer') => Promise<User>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    const token = await getToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const u = await apiGet<User>('/auth/me');
      setUser(u);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await setToken(null);
        setUser(null);
      } else {
        setUser((previous) => previous === undefined ? null : previous);
        throw error;
      }
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refresh().catch(() => {}); });
    // Ignore an older in-flight 403 once that exact rules version was accepted.
    const unsubscribe = onRulesReviewRequired((version) => setUser((current) => current && current.accepted_rules_version !== version ? { ...current, current_rules_version: version, rules_acceptance_required: true } : current));
    return () => { sub.remove(); unsubscribe(); };
  }, [refresh]);

  const signIn = async (email: string, password: string) => {
    const r = await apiPost<{ token: string; user: User }>('/auth/login', { email, password });
    await setToken(r.token);
    setUser(r.user);
    return r.user;
  };

  const signUp = async (
    email: string,
    password: string,
    name: string,
    role: 'client' | 'trainer'
  ) => {
    const r = await apiPost<{ token: string; user: User }>('/auth/register', {
      email,
      password,
      name,
      role,
    });
    await setToken(r.token);
    setUser(r.user);
    return r.user;
  };

  const signOut = async () => {
    await setToken(null);
    setUser(null);
  };

  return (
    <Ctx.Provider value={{ user, signIn, signUp, signOut, refresh }}>{children}</Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}
