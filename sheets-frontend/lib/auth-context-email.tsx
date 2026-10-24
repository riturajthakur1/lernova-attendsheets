"use client";
import React, { createContext, useContext, useEffect, useState } from "react";
import { getDeviceFingerprint } from "./deviceFingerprint";
import {
  API_URL,
  ApiError,
  apiErrorText,
  currentAccessToken,
  notifySessionExpired,
  requestSignal,
  authorizationHeaders,
  startCookieSession,
  clearClientSession,
} from "./api-client";
export { API_URL, ApiError } from "./api-client";
export interface User {
  id: string;
  email: string;
  name: string;
  role?: string;
  institution_id?: string | null;
  department_id?: string | null;
  batch_id?: string | null;
  plan_tier?: string;
  device_pending?: boolean;
}
export interface AuthResult {
  success: boolean;
  message: string;
  role?: string;
  user?: User;
}
export interface AuthSession {
  access_token: string;
  user: User;
  device_pending?: boolean;
}
export interface SignupDetails {
  department_code?: string;
  batch_code?: string;
  join_code?: string;
  profile?: Record<string, unknown>;
  institution_details?: Record<string, unknown>;
  device_id?: string;
  device_info?: unknown;
  age_band?: string;
  guardian_email?: string;
}
interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  sessionError: string;
  isAuthenticated: boolean;
  signup: (
    email: string,
    password: string,
    name: string,
    role?: string,
    details?: SignupDetails,
  ) => Promise<AuthResult>;
  login: (
    email: string,
    password: string,
    rememberMe?: boolean,
    role?: string,
  ) => Promise<AuthResult>;
  acceptSession: (session: AuthSession, rememberMe?: boolean) => void;
  verifyEmail: (email: string, code: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  resetPassword: (
    email: string,
    code: string,
    newPassword: string,
  ) => Promise<AuthResult>;
  requestChangePassword: () => Promise<AuthResult>;
  changePassword: (code: string, newPassword: string) => Promise<AuthResult>;
  updateProfile: (name: string) => Promise<{ success: boolean; user: User }>;
  refreshUser: () => Promise<void>;
  resendVerificationCode: (email: string) => Promise<AuthResult>;
  deleteAccount: (password: string) => Promise<AuthResult>;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function dashboardPath(role?: string) {
  return role === "student"
    ? "/student/dashboard/overview"
    : role === "owner"
      ? "/admin"
      : role === "hod"
        ? "/hod"
        : role === "super_admin"
          ? "/super-admin"
          : "/dashboard/overview";
}
export async function authRequest<T = Record<string, unknown>>(
  endpoint: string,
  options: RequestInit = {},
  authenticated = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  const token = currentAccessToken();
  if (authenticated)
    for (const [key, value] of Object.entries(authorizationHeaders(token)))
      headers.set(key, value);
  let response: Response;
  try {
    // Never retry writes: an interrupted response may still have committed.
    response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: "include",
      signal: requestSignal(options.signal),
      cache: "no-store",
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    )
      throw new Error(
        "The request timed out. Check your connection and try again.",
      );
    throw new Error("Unable to connect. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (authenticated && response.status === 401) notifySessionExpired(token);
    throw new ApiError(
      apiErrorText(data.detail || data.message),
      response.status,
      data,
    );
  }
  return data as T;
}
const keys = [
  "access_token",
  "user",
  "user_role",
  "remember_me",
  "pending_signup_role",
];
function clearStorage() {
  clearClientSession();
  for (const key of keys) {
    try {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    } catch {
      /* Cookie sessions also work when browser storage is disabled. */
    }
  }
}
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const acceptSession = (session: AuthSession) => {
    if (!session.user?.id || !session.user.role)
      throw new Error(
        "The server returned an incomplete session. Please sign in again.",
      );
    clearStorage();
    setToken(startCookieSession());
    setUser({
      ...session.user,
      device_pending: !!(session.device_pending || session.user.device_pending),
    });
    setSessionError("");
  };
  useEffect(() => {
    let active = true;
    clearStorage();
    const expire = () => {
      clearStorage();
      setToken(null);
      setUser(null);
      setSessionError("Your session expired. Please sign in again.");
    };
    window.addEventListener("lernova:session-expired", expire);
    const initialSession = currentAccessToken();
    async function restore() {
      try {
        const current = await authRequest<User>("/auth/me", {}, false);
        if (active && initialSession === currentAccessToken()) {
          setToken(startCookieSession());
          setUser(current);
        }
      } catch (error) {
        if (active && !(error instanceof ApiError && error.status === 401))
          setSessionError(
            error instanceof Error
              ? error.message
              : "Unable to verify your session.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    void restore();
    return () => {
      active = false;
      window.removeEventListener("lernova:session-expired", expire);
    };
  }, []);
  const action = async (
    endpoint: string,
    body?: unknown,
    fallback = "Request completed",
    authenticated = true,
  ): Promise<AuthResult> => {
    try {
      const data = await authRequest<{ message?: string }>(
        endpoint,
        { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) },
        authenticated,
      );
      return { success: true, message: data.message || fallback };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : "Request failed",
      };
    }
  };
  const signup = async (
    email: string,
    password: string,
    name: string,
    role = "teacher",
    details: SignupDetails = {},
  ) => {
    let device = {};
    if (role === "student" && !details.device_id) {
      const info = await getDeviceFingerprint();
      device = { device_id: info.id, device_info: info };
    }
    return action(
      "/enterprise/auth/signup",
      { email, password, name, role, ...details, ...device },
      "Check your email for a verification code.",
      false,
    );
  };
  const login = async (
    email: string,
    password: string,
    rememberMe = false,
    role = "teacher",
  ): Promise<AuthResult> => {
    try {
      const device = role === "student" ? await getDeviceFingerprint() : null;
      const session = await authRequest<AuthSession>(
        "/enterprise/auth/login",
        {
          method: "POST",
          body: JSON.stringify({
            email,
            password,
            role,
            remember_me: rememberMe,
            ...(device ? { device_id: device.id, device_info: device } : {}),
          }),
        },
        false,
      );
      acceptSession(session);
      return {
        success: true,
        message: "Signed in.",
        role: session.user.role,
        user: session.user,
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : "Sign in failed.",
      };
    }
  };
  const verifyEmail = async (
    email: string,
    code: string,
  ): Promise<AuthResult> => {
    try {
      const session = await authRequest<AuthSession>(
        "/enterprise/auth/verify",
        { method: "POST", body: JSON.stringify({ email, code }) },
        false,
      );
      acceptSession(session);
      return {
        success: true,
        message: "Your email is verified.",
        role: session.user.role,
        user: session.user,
      };
    } catch (error) {
      return {
        success: false,
        message:
          error instanceof Error ? error.message : "Verification failed.",
      };
    }
  };
  const refreshUser = async () => {
    const current = await authRequest<User>("/auth/me");
    setUser(current);
    setToken(currentAccessToken());
    setSessionError("");
  };
  const logout = async () => {
    try {
      await authRequest("/auth/logout", { method: "POST" });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    clearStorage();
    setUser(null);
    setToken(null);
    setSessionError("");
  };
  const updateProfile = async (name: string) => {
    try {
      await authRequest("/auth/update-profile", {
        method: "PUT",
        body: JSON.stringify({ name }),
      });
      const current = await authRequest<User>("/auth/me");
      setUser(current);
      return { success: true, user: current };
    } catch {
      return { success: false, user: user! };
    }
  };
  const deleteAccount = async (password: string): Promise<AuthResult> => {
    try {
      await authRequest(
        user?.role === "student"
          ? "/auth/student/delete-account"
          : "/auth/delete-account",
        { method: "DELETE", body: JSON.stringify({ password }) },
      );
      clearStorage();
      setUser(null);
      setToken(null);
      return { success: true, message: "Your account has been deleted." };
    } catch (error) {
      return {
        success: false,
        message:
          error instanceof Error ? error.message : "Unable to delete account.",
      };
    }
  };
  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        sessionError,
        isAuthenticated: !!token && !!user && !user.device_pending,
        signup,
        login,
        acceptSession,
        verifyEmail,
        logout,
        refreshUser,
        updateProfile,
        deleteAccount,
        resendVerificationCode: (email) =>
          action(
            "/enterprise/auth/resend",
            { email },
            "A new code has been sent.",
            false,
          ),
        requestPasswordReset: (email) =>
          action(
            "/auth/request-password-reset",
            { email },
            "If an account matches, you will receive a reset code.",
            false,
          ),
        resetPassword: (email, code, newPassword) =>
          action(
            "/auth/reset-password",
            { email, code, new_password: newPassword },
            "Password reset. You can now sign in.",
            false,
          ),
        requestChangePassword: () =>
          action(
            "/auth/request-change-password",
            undefined,
            "Check your email for a code.",
          ),
        changePassword: async (code, newPassword) => {
          const result = await action(
            "/auth/change-password",
            { code, new_password: newPassword },
            "Password changed. Please sign in again.",
          );
          if (result.success) {
            clearStorage();
            setUser(null);
            setToken(null);
          }
          return result;
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
export async function apiCallWithAuth(
  endpoint: string,
  options: RequestInit = {},
) {
  return authRequest(endpoint, options);
}
