"use client";

import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function HelpDrawer({
  title,
  steps,
  className,
}: {
  title: string;
  steps: string[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-11 items-center gap-2 rounded-control border border-line bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-canvas",
          className,
        )}
      >
        <CircleHelp className="size-4" aria-hidden />? Cara Pakai
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} title={title} variant="drawer">
        <ol className="space-y-4">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                {index + 1}
              </span>
              <p className="pt-0.5 text-[15px] leading-6 text-ink">{step}</p>
            </li>
          ))}
        </ol>
      </Dialog>
    </>
  );
}
