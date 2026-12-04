import { hashPin } from "../lib/auth/pin";

const pin = process.argv[2] ?? prompt("PIN 6 digit:");

if (!pin) {
  console.error("PIN wajib diisi. Contoh: bun run auth:hash 123456");
  process.exit(1);
}

try {
  console.log(await hashPin(pin));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
