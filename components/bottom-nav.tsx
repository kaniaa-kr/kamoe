"use client";

import Link from "next/link";
import { useState } from "react";
import { FileDown, Images, Menu, Upload } from "lucide-react";
import { NAV_ITEMS, type NavKey } from "@/components/nav-items";
import { LogoutAction } from "@/components/logout-action";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const MOBILE_ITEMS = NAV_ITEMS.filter((item) => item.key !== "impor");

export function BottomNav({ active }: { active: NavKey }) {
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <>
      <nav
        aria-label="Menu utama"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-sm font-semibold transition-colors",
                  isActive ? "text-primary" : "text-muted hover:text-ink",
                )}
              >
                <Icon className="size-5" aria-hidden />
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className="flex h-16 flex-col items-center justify-center gap-1 text-sm font-semibold text-muted transition-colors hover:text-ink"
          >
            <Menu className="size-5" aria-hidden />
            Lainnya
          </button>
        </div>
      </nav>

      <Dialog
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Lainnya"
        description="Aksi lain dan pengaturan sesi"
        variant="sheet"
      >
        <div className="space-y-1">
          <Link
            href="/import"
            onClick={() => setMoreOpen(false)}
            className="flex h-12 items-center gap-3 rounded-control px-3 text-sm font-medium text-ink transition-colors hover:bg-canvas"
          >
            <Upload className="size-[18px] text-muted" aria-hidden />
            Impor data
          </Link>
          <a
            href="/api/export/lpj"
            onClick={() => setMoreOpen(false)}
            className="flex h-12 items-center gap-3 rounded-control px-3 text-sm font-medium text-ink transition-colors hover:bg-canvas"
          >
            <FileDown className="size-[18px] text-muted" aria-hidden />
            Unduh laporan (LPJ)
          </a>
          <a
            href="/api/export/receipts"
            onClick={() => setMoreOpen(false)}
            className="flex h-12 items-center gap-3 rounded-control px-3 text-sm font-medium text-ink transition-colors hover:bg-canvas"
          >
            <Images className="size-[18px] text-muted" aria-hidden />
            Unduh bukti nota
          </a>
          <div className="border-t border-line pt-1">
            <LogoutAction className="h-12 justify-start px-3 text-sm font-medium" />
          </div>
        </div>
      </Dialog>
    </>
  );
}
