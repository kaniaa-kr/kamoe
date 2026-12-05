"use client";

import { usePathname } from "next/navigation";
import { BottomNav } from "@/components/bottom-nav";
import { FloatingAdd } from "@/components/floating-add";
import { resolveActive } from "@/components/nav-items";
import { Sidebar } from "@/components/sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname?.startsWith("/login")) {
    return <>{children}</>;
  }

  const active = resolveActive(pathname);

  return (
    <div className="min-h-dvh bg-canvas">
      <a
        href="#konten"
        className="sr-only rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
      >
        Lewati ke konten
      </a>

      <Sidebar active={active} />

      <div className="lg:pl-60">
        <main
          id="konten"
          className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8"
        >
          {children}
        </main>
      </div>

      <BottomNav active={active} />
      {active === "beranda" ? <FloatingAdd href="/transactions?tambah=1" /> : null}
    </div>
  );
}
