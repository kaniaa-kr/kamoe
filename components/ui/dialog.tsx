"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

type DialogVariant = "center" | "sheet" | "drawer";

const VARIANTS: Record<DialogVariant, string> = {
  center:
    "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg rounded-card border border-line",
  sheet:
    "mb-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-card border-t border-line sm:m-auto sm:max-w-lg sm:rounded-card sm:border",
  drawer: "m-0 ml-auto h-dvh max-h-none w-full max-w-xl rounded-none border-l border-line",
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = "center",
  dismissible = true,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  variant?: DialogVariant;
  dismissible?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      document.documentElement.style.overflow = "hidden";
    }
    if (!open && element.open) {
      element.close();
    }
    if (!open) {
      document.documentElement.style.overflow = "";
    }
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onCancel={(event) => {
        if (!dismissible) event.preventDefault();
      }}
      onClick={(event) => {
        if (!dismissible) return;
        if (event.target === ref.current) onClose();
      }}
      className={cn(
        "z-50 overflow-hidden bg-surface p-0 text-ink shadow-xl backdrop:bg-ink/45",
        VARIANTS[variant],
        className,
      )}
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-sm leading-5 text-muted">{description}</p>
            ) : null}
          </div>
          {dismissible ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="grid size-11 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-canvas hover:text-ink"
            >
              <X className="size-5" aria-hidden />
            </button>
          ) : null}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer ? (
          <footer className="border-t border-line bg-surface px-5 py-3">{footer}</footer>
        ) : null}
      </div>
    </dialog>
  );
}
