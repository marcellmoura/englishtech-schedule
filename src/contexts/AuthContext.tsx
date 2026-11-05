import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { PropsWithChildren } from "react";
import axios from "axios";

import { api, setApiToken } from "../services/api";
import * as authService from "../services/authService";
import { AuthSession } from "../types/Auth";

type AuthContextData = {
  session: AuthSession | null;
  sessionMessage: string;
  isSigningOut: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<string | null>;
};

const AuthContext = createContext<AuthContextData | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionMessage, setSessionMessage] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);
  const sessionRef = useRef<AuthSession | null>(null);
  const signingOutRef = useRef(false);

  const clearSession = useCallback((message = "") => {
    sessionRef.current = null;
    setApiToken(null);
    setSession(null);
    setSessionMessage(message);
  }, []);

  async function signIn(email: string, password: string) {
    setSessionMessage("");
    const result = await authService.login(email, password);
    sessionRef.current = result;
    setApiToken(result.token);
    setSession(result);
  }

  async function signOut() {
    if (signingOutRef.current) {
      return null;
    }
    signingOutRef.current = true;
    setIsSigningOut(true);
    const current = sessionRef.current;
    let warning: string | null = null;
    try {
      if (current) {
        await authService.logout(current.token);
      }
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 401) {
        warning =
          "Você saiu deste aparelho, mas não foi possível encerrar a sessão no servidor. Ela expirará automaticamente.";
      }
    } finally {
      if (!sessionRef.current || sessionRef.current.token === current?.token) {
        clearSession();
      }
      signingOutRef.current = false;
      setIsSigningOut(false);
    }

    return warning;
  }

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = setTimeout(
      () => {
        clearSession("Sua sessão expirou. Entre novamente.");
      },
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );

    const interceptor = api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (
          axios.isAxiosError(error) &&
          error.response?.status === 401 &&
          error.config?.headers.Authorization === `Bearer ${sessionRef.current?.token}`
        ) {
          clearSession("Sua sessão não é mais válida. Entre novamente.");
        }

        return Promise.reject(error);
      },
    );

    return () => {
      clearTimeout(timer);
      api.interceptors.response.eject(interceptor);
    };
  }, [session, clearSession]);

  return (
    <AuthContext.Provider value={{ session, sessionMessage, isSigningOut, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  }

  return context;
}
