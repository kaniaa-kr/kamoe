"use client";

import Link from "next/link";
import { FileDown, Images, Wallet } from "lucide-react";
import { NAV_ITEMS, type NavKey } from "@/components/nav-items";
import { LogoutAction } from "@/components/logout-action";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function Sidebar({ active }: { active: NavKey }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface lg:flex">
      <div className="px-5 py-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-control bg-primary text-accent">
            <Wallet className="size-5" aria-hidden />
          </span>
          <p className="text-lg font-semibold leading-tight tracking-tight text-ink">{APP_NAME}</p>
        </div>
        <p className="mt-2 text-sm leading-snug text-muted">{APP_TAGLINE}</p>
      </div>

      <nav aria-label="Menu utama" className="mt-2 flex-1 space-y-1 px-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.key;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary-soft text-primary"
                  : "text-muted hover:bg-canvas hover:text-ink",
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-1 border-t border-line p-3">
        <a
          href="/api/export/lpj"
          className="flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium text-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          <FileDown className="size-[18px]" aria-hidden />
          Unduh laporan (LPJ)
        </a>
        <a
          href="/api/export/receipts"
          className="flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium text-muted transition-colors hover:bg-canvas hover:text-ink"
        >
          <Images className="size-[18px]" aria-hidden />
          Unduh bukti nota
        </a>
        <LogoutAction className="h-11 px-3 text-sm font-medium text-muted hover:text-danger" />
      </div>
    </aside>
  );
}
