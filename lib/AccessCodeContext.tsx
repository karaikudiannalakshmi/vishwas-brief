"use client";

import { createContext, useContext, useState, ReactNode } from "react";

const STORAGE_KEY = "vishwas-brief-access-code";

type Ctx = { code: string };
const AccessCodeContext = createContext<Ctx | undefined>(undefined);

export function useAccessCode(): string {
  const ctx = useContext(AccessCodeContext);
  if (!ctx) throw new Error("useAccessCode must be used within AccessCodeGate");
  return ctx.code;
}

export function AccessCodeGate({ children }: { children: ReactNode }) {
  // Lazy-initialized from sessionStorage - this only ever runs in the
  // browser (the component tree above this is client-only), so there's no
  // server-rendered HTML to mismatch against.
  const [{ code }, setAuthState] = useState<{ code: string | null }>(() => ({
    code: typeof window !== "undefined" ? sessionStorage.getItem(STORAGE_KEY) : null,
  }));
  const [input, setInput] = useState("");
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
        body: JSON.stringify({ code: input }),
      });
      const data = await res.json();
      if (data.ok) {
        sessionStorage.setItem(STORAGE_KEY, input);
        setAuthState({ code: input });
      } else {
        setError(data.error || "Wrong passcode.");
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setChecking(false);
    }
  };

  if (!code) {
    return (
      <div className="max-w-sm mx-auto mt-16">
        <h1 className="text-2xl font-semibold mb-1">Vishwa&apos;s Brief</h1>
        <p className="text-sm text-slate-500 mb-6">
          Enter the passcode you were given to continue.
        </p>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <input
            type="password"
            required
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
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

  return <AccessCodeContext.Provider value={{ code }}>{children}</AccessCodeContext.Provider>;
}
