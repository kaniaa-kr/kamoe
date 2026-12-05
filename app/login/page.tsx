import { Suspense } from "react";
import { Wallet } from "lucide-react";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { LoginForm, LoginFormWithParams } from "./login-form";

export const metadata = {
  title: "Masuk",
};

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-card bg-primary text-accent">
            <Wallet className="size-6" aria-hidden />
          </span>
          <p className="mt-3 text-xl font-semibold tracking-tight text-ink">{APP_NAME}</p>
          <p className="text-sm text-muted">{APP_TAGLINE}</p>
        </div>

        <Suspense fallback={<LoginForm nextPath="/" />}>
          <LoginFormWithParams />
        </Suspense>

        <p className="mt-6 text-center text-sm leading-6 text-muted">
          {process.env.NODE_ENV === "development"
            ? "Mode pengembangan: pembatasan percobaan PIN dinonaktifkan."
            : "Sesi berlaku 7 hari. Setelah 5 percobaan gagal, akses ditahan sementara selama 15 menit."}
        </p>
      </div>
    </main>
  );
}
