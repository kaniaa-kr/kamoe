import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { LogoutButton } from "@/app/logout-button";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", key: "dashboard" },
  { href: "/members", label: "Anggota", key: "members" },
  { href: "/transactions", label: "Transaksi", key: "transactions" },
  { href: "/opname", label: "Opname", key: "opname" },
  { href: "/import", label: "Impor", key: "import" },
] as const;

export function AppHeader({ active }: { active?: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/" className="min-w-0">
          <p className="text-lg font-semibold tracking-tight text-zinc-950">{APP_NAME}</p>
          <p className="truncate text-xs text-zinc-500">{APP_TAGLINE}</p>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const isActive = active === item.key;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <a
            href="/api/export/lpj"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100"
          >
            Export LPJ
          </a>
          <a
            href="/api/export/receipts"
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:text-zinc-900"
          >
            ZIP Bukti
          </a>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
