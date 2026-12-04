/**
 * Sanitasi nama berkas sesuai PRD Bagian 4.8:
 * - spasi menjadi `_`
 * - hanya karakter [a-zA-Z0-9._-] yang dipertahankan
 * - titik berurutan (`..`) diringkas menjadi satu titik
 */
export function sanitizeFileName(input: string): string {
  return input
    .replace(/ /g, "_")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .replace(/\.{2,}/g, ".");
}
