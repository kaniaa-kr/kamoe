import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

export function MoneyText({
  value,
  tone = "default",
  signed = false,
  className,
}: {
  value: number;
  tone?: "default" | "muted" | "positive" | "negative";
  signed?: boolean;
  className?: string;
}) {
  const prefix = signed ? (value > 0 ? "+" : value < 0 ? "-" : "") : "";
  return (
    <span
      className={cn(
        "font-mono tabular-nums",
        tone === "muted" && "text-muted",
        tone === "positive" && "text-success",
        tone === "negative" && "text-danger",
        className,
      )}
    >
      {prefix}
      {formatRupiah(Math.abs(value))}
    </span>
  );
}
