"use client";

import { createContext, useContext, useState, ReactNode } from "react";

const STORAGE_KEY = "vishwas-brief-auth";

type StoredAuth = { email: string; passcode: string; name: string | null };
type Ctx = { email: string; passcode: string; name: string | null };
const AccessCodeContext = createContext<Ctx | undefined>(undefined);

// Returns the headers to attach to every API fetch call, so each route can
// independently check the credentials (not just the page UI).
export function useAuthHeaders(): Record<string, string> {
  const ctx = useContext(AccessCodeContext);
  if (!ctx) throw new Error("useAuthHeaders must be used within AccessCodeGate");
  return { "x-user-email": ctx.email, "x-access-code": ctx.passcode };
}

export function useAuthedUser(): Ctx {
  const ctx = useContext(AccessCodeContext);
  if (!ctx) throw new Error("useAuthedUser must be used within AccessCodeGate");
  return ctx;
}

function readStored(): StoredAuth | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredAuth;
  } catch {
    return null;
  }
}

export function AccessCodeGate({ children }: { children: ReactNode }) {
  // Lazy-initialized from sessionStorage - this only ever runs in the
  // browser (the component tree above this is client-only), so there's no
  // server-rendered HTML to mismatch against.
  const [auth, setAuth] = useState<StoredAuth | null>(readStored);
  const [email, setEmail] = useState("");
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setChecking(true);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, passcode }),
      });
      const data = await res.json();
      if (data.ok) {
        const stored: StoredAuth = { email, passcode, name: data.name || null };
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        setAuth(stored);
      } else {
        setError(data.error || "Email or passcode not recognised.");
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setChecking(false);
    }
  };

  if (!auth) {
    return (
      <div className="max-w-sm mx-auto mt-16">
        <h1 className="text-2xl font-semibold mb-1">Vishwa&apos;s Brief</h1>
        <p className="text-sm text-slate-500 mb-6">
          Sign in with the email and passcode you were given.
        </p>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <input
            type="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="input"
            placeholder="Email"
          />
          <input
            type="password"
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            className="input"
            placeholder="Passcode"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            type="submit"
            disabled={checking}
            className="rounded-md bg-slate-900 px-4 py-2 text-white font-medium hover:bg-slate-700 disabled:opacity-50"
          >
            {checking ? "Checking…" : "Continue"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <AccessCodeContext.Provider
      value={{ email: auth.email, passcode: auth.passcode, name: auth.name }}
    >
      {children}
    </AccessCodeContext.Provider>
  );
}
