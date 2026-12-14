import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { NETWORK_ERROR_MESSAGE, SESSION_EXPIRED_EVENT } from "@/lib/errors";

export type UserRole = "admin" | "operator" | "passenger" | "driver" | "unknown";

export interface AdminProfile {
  user_id: string;
  role: UserRole;
  email?: string;
  first_name?: string;
  last_name?: string;
}

/** Signed in with a password, but the session still needs the emailed
 *  sign-in code before the API will accept it. */
export interface PendingLoginCode {
  emailHint: string | null;
}

/** Signed in with a password, but this staff account must also pass the
 *  authenticator-app (TOTP) step before the API will accept the session.
 *  `enrolled` says whether they already set up an authenticator. */
export interface PendingMfa {
  enrolled: boolean;
}

interface AuthContextValue {
  profile: AdminProfile | null;
  loginCode: PendingLoginCode | null;
  mfa: PendingMfa | null;
  initialized: boolean;
  loading: boolean;
  /** Why the user was signed out or couldn't be signed in (shown on the
   *  login page), e.g. an expired session or no connection. */
  notice: string | null;
  clearNotice: () => void;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const SESSION_EXPIRED_NOTICE = "Your session has expired. Please sign in again.";

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [loginCode, setLoginCode] = useState<PendingLoginCode | null>(null);
  const [mfa, setMfa] = useState<PendingMfa | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  // Who the cached API data belongs to. When the signed-in user changes (or
  // signs out), the cache is wiped so the next person never sees it.
  const cacheOwner = useRef<string | null>(null);
  // Only the latest /me request may set the profile; an older one that
  // resolves after a logout must not bring the previous user back.
  const refreshSeq = useRef(0);

  const resetCacheFor = (userId: string | null) => {
    if (cacheOwner.current !== userId) {
      queryClient.clear();
      cacheOwner.current = userId;
    }
  };

  const refreshProfile = async () => {
    const seq = ++refreshSeq.current;
    const isLatest = () => seq === refreshSeq.current;
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!isLatest()) return;
      resetCacheFor(session?.user.id ?? null);
      if (!session) {
        setProfile(null);
        setLoginCode(null);
        setMfa(null);
        return;
      }
      const base = import.meta.env.VITE_API_BASE_URL || "";
      const headers = { Authorization: `Bearer ${session.access_token}` };
      const response = await fetch(`${base}/api/auth/me`, { headers });
      if (!isLatest()) return;
      if (response.status === 403) {
        const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
        if (!isLatest()) return;
        const detail = body?.detail;
        if (typeof detail === "object" && detail !== null && (detail as { code?: unknown }).code === "mfa_required") {
          // Staff account: the authenticator-app step is missing.
          const mfaStatus = await fetch(`${base}/api/auth/mfa/status`, { headers })
            .then((r) => (r.ok ? (r.json() as Promise<{ required: boolean; verified: boolean; enrolled: boolean }>) : null))
            .catch(() => null);
          if (!isLatest()) return;
          setProfile(null);
          setLoginCode(null);
          // If the status call failed, still ask for the step: the screen
          // checks Supabase for an existing authenticator either way.
          setMfa({ enrolled: Boolean(mfaStatus?.enrolled) });
          return;
        }
        // Maybe only the emailed sign-in code is missing for this session.
        const codeStatus = await fetch(`${base}/api/auth/login-code/status`, { headers })
          .then((r) => (r.ok ? (r.json() as Promise<{ required: boolean; verified: boolean; email_hint?: string | null }>) : null))
          .catch(() => null);
        if (!isLatest()) return;
        setProfile(null);
        setMfa(null);
        setLoginCode(
          codeStatus?.required && !codeStatus.verified ? { emailHint: codeStatus.email_hint ?? null } : null,
        );
        return;
      }
      if (response.status === 401) {
        // The stored session is no longer valid (expired or revoked).
        setProfile(null);
        setLoginCode(null);
        setMfa(null);
        setNotice(SESSION_EXPIRED_NOTICE);
        await supabase.auth.signOut();
        return;
      }
      if (!response.ok) {
        setProfile(null);
        setLoginCode(null);
        setMfa(null);
        setNotice("SeatPass couldn't load your account right now. Please try again in a moment.");
        return;
      }
      const data = (await response.json()) as {
        id: string;
        role: string;
        email?: string;
        first_name?: string;
        last_name?: string;
      };
      if (!isLatest()) return;
      setLoginCode(null);
      setMfa(null);
      setProfile({
        user_id: data.id,
        role: (data.role as UserRole) ?? "unknown",
        email: data.email,
        first_name: data.first_name,
        last_name: data.last_name,
      });
    } catch {
      if (isLatest()) {
        setProfile(null);
        setNotice(NETWORK_ERROR_MESSAGE);
      }
    } finally {
      if (isLatest()) {
        setLoading(false);
        setInitialized(true);
      }
    }
  };

  useEffect(() => {
    void refreshProfile();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      resetCacheFor(session?.user.id ?? null);
      void refreshProfile();
    });

    // apiFetch reports a 401 on any request: the session ended mid-use.
    const onSessionExpired = () => {
      void logout().then(() => setNotice(SESSION_EXPIRED_NOTICE));
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
    };
    // Subscribe once. The helpers only use refs, setters and the query client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Doesn't touch `loading`: that flag puts the whole app on its loading
  // screen, which would unmount the login form and lose its error message.
  // The form shows its own busy state; success loads the profile via
  // onAuthStateChange.
  const login = async (email: string, password: string) => {
    setNotice(null);
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      throw error;
    }
  };

  const logout = async () => {
    refreshSeq.current++; // drop any /me still in flight
    await supabase.auth.signOut();
    resetCacheFor(null);
    setProfile(null);
    setLoginCode(null);
    setMfa(null);
    setLoading(false);
  };

  return (
    <AuthContext.Provider
      value={{
        profile,
        loginCode,
        mfa,
        initialized,
        loading,
        notice,
        clearNotice: () => setNotice(null),
        login,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
