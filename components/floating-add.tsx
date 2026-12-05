import Link from "next/link";
import { Plus } from "lucide-react";

export function FloatingAdd({
  href,
  onClick,
  label = "Tambah transaksi",
}: {
  href?: string;
  onClick?: () => void;
  label?: string;
}) {
  const className =
    "fixed bottom-20 right-4 z-40 grid size-14 place-items-center rounded-full bg-primary text-white shadow-lg transition-colors hover:bg-primary/90 lg:hidden";

  if (href) {
    return (
      <Link href={href} aria-label={label} className={className}>
        <Plus className="size-6" aria-hidden />
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} aria-label={label} className={className}>
      <Plus className="size-6" aria-hidden />
    </button>
  );
}
