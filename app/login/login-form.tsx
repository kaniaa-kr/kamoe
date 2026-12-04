"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

type LoginResponse = {
  ok?: boolean;
  error?: string;
  message?: string;
};

export function LoginFormWithParams() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return <LoginForm nextPath={safeNext} />;
}

export function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isPinComplete = /^\d{6}$/.test(pin);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !isPinComplete) return;

    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const body = (await response.json().catch(() => ({}))) as LoginResponse;

      if (!response.ok) {
        setError(body.message ?? "PIN tidak dapat diverifikasi. Silakan coba lagi.");
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setError("Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm"
    >
      <label htmlFor="pin" className="block text-sm font-medium text-zinc-700">
        PIN
      </label>
      <input
        id="pin"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        required
        autoFocus
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "pin-error" : undefined}
        className="mt-2 w-full rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] tabular-nums text-zinc-950 outline-none transition focus:border-zinc-900 focus:bg-white focus:ring-2 focus:ring-zinc-900/10"
        placeholder="••••••"
      />

      {error ? (
        <p id="pin-error" role="alert" className="mt-3 text-sm leading-5 text-red-600">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting || !isPinComplete}
        className="mt-5 w-full rounded-xl bg-zinc-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? "Memeriksa…" : "Masuk"}
      </button>
    </form>
  );
}
