import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "default" | "estimate";
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-card border border-line bg-surface p-5",
        tone === "estimate" && "border-dashed",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted">{label}</p>
        {icon ? <span className="text-muted">{icon}</span> : null}
      </div>
      <p className="mt-2 font-mono text-3xl font-semibold tracking-tight text-ink tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-1.5 text-sm leading-5 text-muted">{hint}</p> : null}
    </section>
  );
}
