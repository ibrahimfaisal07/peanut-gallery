import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export interface SignUpResult {
  needsEmailConfirmation: boolean;
  usernameError: string | null;
}

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signUp: (
    email: string,
    password: string,
    username?: string,
  ) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const init = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (active) {
          setSession(data.session ?? null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void init();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (active) {
          setSession(nextSession);
          setLoading(false);
        }
      },
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signUp: async (email, password, username) => {
        const trimmedEmail = email.trim();
        const trimmedUsername = username?.trim().toLowerCase() ?? '';

        if (trimmedUsername && !USERNAME_PATTERN.test(trimmedUsername)) {
          throw new Error(
            'Username must be 3–20 lowercase letters, numbers, or underscores.',
          );
        }

        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });

        if (error) {
          throw new Error(error.message);
        }

        const needsEmailConfirmation = !data.session;
        let usernameError: string | null = null;

        if (data.session && data.user && trimmedUsername) {
          const { error: profileError } = await supabase
            .from('profiles')
            .update({ username: trimmedUsername })
            .eq('id', data.user.id);

          if (profileError) {
            usernameError =
              profileError.code === '23505'
                ? 'That username is already taken.'
                : profileError.message;
          }
        }

        return { needsEmailConfirmation, usernameError };
      },
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          throw new Error(error.message);
        }
      },
      signOut: async () => {
        const { error } = await supabase.auth.signOut();
        if (error) {
          throw new Error(error.message);
        }
      },
    }),
    [session, loading],
  );

  return createElement(AuthContext.Provider, { value }, children);
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
