"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

type LifeOsAuthStatus = {
  ok?: boolean;
  auth_required?: boolean;
  dev_users?: LifeOsAuthUser[];
};

export type LifeOsAuthUser = {
  id?: string;
  username: string;
  display_name: string;
  tenant_id: string;
  role?: string;
};

const DISABLED_LIFE_OS_VALUES = new Set(["0", "false", "off"]);
const TOKEN_KEY = "life-os:auth-token";
const USER_KEY = "life-os:auth-user";
const AUTH_FETCH_BRIDGE_FLAG = "__lifeOsAuthFetchBridgeInstalled";

declare global {
  interface Window {
    [AUTH_FETCH_BRIDGE_FLAG]?: boolean;
  }
}

export function shouldUseLifeOsAuth() {
  const value = String(process.env.VITE_LIFE_OS_PLANE_MODE ?? "").toLowerCase();
  return !DISABLED_LIFE_OS_VALUES.has(value);
}

export function lifeOsAuthToken() {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(TOKEN_KEY) || "";
}

export function lifeOsCurrentUser(): LifeOsAuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as LifeOsAuthUser) : null;
  } catch {
    return null;
  }
}

export function lifeOsTenantId(fallback = "local-default") {
  return lifeOsCurrentUser()?.tenant_id || fallback;
}

export function lifeOsUserId(fallback = "alex") {
  return lifeOsCurrentUser()?.id || lifeOsCurrentUser()?.username || fallback;
}

export function lifeOsAuthHeaders(headers?: HeadersInit) {
  const next = new Headers(headers || {});
  const token = lifeOsAuthToken();
  if (shouldUseLifeOsAuth() && token && !next.has("Authorization")) {
    next.set("Authorization", `Bearer ${token}`);
  }
  return next;
}

export function lifeOsSignOut() {
  if (typeof window === "undefined") return;
  clearLifeOsAuthStorage();
  window.location.reload();
}

function clearLifeOsAuthStorage() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function installLifeOsAuthFetchBridge() {
  if (typeof window === "undefined" || window[AUTH_FETCH_BRIDGE_FLAG]) return;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = fetchUrl(input);
    if (!shouldAttachAuth(url)) return originalFetch(input, init);
    const existingHeaders = init.headers || (input instanceof Request ? input.headers : undefined);
    return originalFetch(input, { ...init, headers: lifeOsAuthHeaders(existingHeaders) });
  };
  window[AUTH_FETCH_BRIDGE_FLAG] = true;
}

export function LifeOsAuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LifeOsAuthStatus | null>(null);
  const [isReady, setIsReady] = useState(!shouldUseLifeOsAuth());
  const [isCheckingAuth, setIsCheckingAuth] = useState(shouldUseLifeOsAuth());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [username, setUsername] = useState("alex");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const validateExistingToken = useCallback(async (nextStatus: LifeOsAuthStatus) => {
    installLifeOsAuthFetchBridge();
    if (!nextStatus.auth_required) {
      clearLifeOsAuthStorage();
      return true;
    }
    const token = lifeOsAuthToken();
    if (!token) return false;
    const response = await fetch("/api/life-os/auth/me", { headers: lifeOsAuthHeaders() });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.ok === false) {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(USER_KEY);
      return false;
    }
    window.localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    return true;
  }, []);

  useEffect(() => {
    if (!shouldUseLifeOsAuth()) {
      setIsCheckingAuth(false);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setIsCheckingAuth(true);
      try {
        const response = await fetch("/api/life-os/auth/status");
        const data = (await response.json()) as LifeOsAuthStatus;
        if (cancelled) return;
        setStatus(data);
        const ready = await validateExistingToken(data);
        if (cancelled) return;
        if (ready) setIsReady(true);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Life OS auth unavailable");
      } finally {
        if (!cancelled) setIsCheckingAuth(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [validateExistingToken]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/life-os/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data?.ok === false) throw new Error(data?.error || `HTTP ${response.status}`);
      window.localStorage.setItem(TOKEN_KEY, String(data.access_token || ""));
      window.localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      installLifeOsAuthFetchBridge();
      setIsReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!shouldUseLifeOsAuth() || isReady) return <>{children}</>;

  if (isCheckingAuth) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-canvas px-4">
        <div className="flex items-center gap-2 text-12 text-secondary" role="status" aria-live="polite">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent-primary" />
          Opening Life OS
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full items-center justify-center bg-canvas px-4">
      <form
        className="shadow-sm w-full max-w-[360px] rounded-md border border-subtle-1 bg-surface-1 p-4"
        onSubmit={submit}
      >
        <div className="text-16 font-semibold text-primary">Life OS</div>
        <div className="mt-1 text-12 leading-5 text-secondary">Sign in to this local workspace.</div>
        <label className="mt-4 block text-11 font-medium text-tertiary" htmlFor="life-os-username">
          User
        </label>
        <input
          id="life-os-username"
          className="focus:border-accent-primary mt-1 h-9 w-full rounded border border-subtle bg-surface-2 px-3 text-13 text-primary outline-none"
          value={username}
          autoComplete="username"
          onChange={(event) => setUsername(event.target.value)}
        />
        <label className="mt-3 block text-11 font-medium text-tertiary" htmlFor="life-os-password">
          Password
        </label>
        <input
          id="life-os-password"
          className="focus:border-accent-primary mt-1 h-9 w-full rounded border border-subtle bg-surface-2 px-3 text-13 text-primary outline-none"
          value={password}
          type="password"
          autoComplete="current-password"
          onChange={(event) => setPassword(event.target.value)}
        />
        {status?.dev_users?.length ? (
          <div className="mt-3 text-11 leading-5 text-tertiary">
            Users: {status.dev_users.map((user) => user.display_name || user.username).join(", ")}
          </div>
        ) : null}
        {error ? (
          <div className="border-red-200 bg-red-50 text-red-700 mt-3 rounded border px-2 py-1.5 text-12">{error}</div>
        ) : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-4 h-9 w-full rounded bg-accent-primary px-3 text-13 font-medium text-on-color hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Signing in..." : "Enter Life OS"}
        </button>
      </form>
    </div>
  );
}

function fetchUrl(input: RequestInfo | URL) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function shouldAttachAuth(rawUrl: string) {
  if (!shouldUseLifeOsAuth()) return false;
  const url = new URL(rawUrl, window.location.origin);
  if (url.origin !== window.location.origin) return false;
  return ["/api", "/auth", "/life-api", "/life-files"].some((prefix) => url.pathname.startsWith(prefix));
}
