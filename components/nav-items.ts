import { Home, ReceiptText, Upload, Users, Wallet } from "lucide-react";

export type NavKey = "beranda" | "anggota" | "transaksi" | "cek-kas" | "impor";

export const NAV_ITEMS = [
  { key: "beranda", href: "/", label: "Beranda", icon: Home },
  { key: "anggota", href: "/members", label: "Anggota", icon: Users },
  { key: "transaksi", href: "/transactions", label: "Transaksi", icon: ReceiptText },
  { key: "cek-kas", href: "/opname", label: "Cek Kas", icon: Wallet },
  { key: "impor", href: "/import", label: "Impor Data", icon: Upload },
] as const satisfies ReadonlyArray<{
  key: NavKey;
  href: string;
  label: string;
  icon: typeof Home;
}>;

export function resolveActive(pathname: string | null): NavKey {
  if (pathname === "/members") return "anggota";
  if (pathname === "/transactions") return "transaksi";
  if (pathname === "/opname") return "cek-kas";
  if (pathname === "/import") return "impor";
  return "beranda";
}
