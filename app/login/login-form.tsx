"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";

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
        setError(body.message ?? "PIN belum benar. Periksa lalu coba lagi.");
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
      className="rounded-card border border-line bg-surface p-5 shadow-sm"
    >
      <Label htmlFor="pin">PIN 6 digit</Label>
      <Input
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
        className="mt-2 text-center text-2xl tracking-[0.5em] tabular-nums"
        placeholder="••••••"
      />

      {error ? (
        <p id="pin-error" role="alert" className="mt-3 text-sm leading-5 text-danger">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={submitting || !isPinComplete} className="mt-5 w-full">
        {submitting ? "Memeriksa…" : "Masuk"}
      </Button>
    </form>
  );
}
