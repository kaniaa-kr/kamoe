import { cn } from "@/lib/utils";

export function Progress({
  value,
  tone = "accent",
  label,
}: {
  value: number;
  tone?: "accent" | "danger";
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      aria-label={label}
      className="h-2 w-full overflow-hidden rounded-full bg-canvas"
    >
      <div
        className={cn("h-full rounded-full", tone === "danger" ? "bg-danger" : "bg-accent")}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
