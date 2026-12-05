import { hashPin } from "../lib/auth/pin";

const pin = process.argv[2] ?? prompt("PIN 6 digit:");

if (!pin) {
  console.error("PIN wajib diisi. Contoh: bun run auth:hash 123456");
  process.exit(1);
}

try {
  const hash = await hashPin(pin);
  const escaped = hash.replaceAll("$", "\\$");
  console.log(`PIN_HASH='${escaped}'`);
  console.error("Salin baris di atas ke .env, lalu restart server dev.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
