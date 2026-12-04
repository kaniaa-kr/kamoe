import Link from "next/link";
import { Suspense } from "react";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { LoginForm, LoginFormWithParams } from "./login-form";

export const metadata = {
  title: "Masuk",
};

export default function LoginPage() {
  return (
    <main
      className="flex min-h-screen flex-1 items-center justify-center bg-[#F7F5F0] px-5 py-12 text-zinc-900"
      style={{ colorScheme: "light" }}
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium tracking-wide text-zinc-600"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
            {APP_TAGLINE}
          </Link>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight text-zinc-950">
            Masuk ke {APP_NAME}
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-500">
            Masukkan PIN 6 digit untuk membuka pembukuan kas.
          </p>
        </div>

        <Suspense fallback={<LoginForm nextPath="/" />}>
          <LoginFormWithParams />
        </Suspense>

        <p className="mt-8 text-center text-xs leading-5 text-zinc-400">
          {process.env.NODE_ENV === "development"
            ? "Mode pengembangan: pembatasan percobaan PIN dinonaktifkan."
            : "Sesi berlaku 7 hari. Setelah 5 percobaan gagal, akses ditahan sementara selama 15 menit."}
        </p>
      </div>
    </main>
  );
}
