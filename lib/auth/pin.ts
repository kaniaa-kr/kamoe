import bcrypt from "bcryptjs";
import { PIN_LENGTH } from "../constants";

const PIN_PATTERN = new RegExp(`^\\d{${PIN_LENGTH}}$`);

export function isValidPinFormat(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

export async function hashPin(pin: string, rounds = 10): Promise<string> {
  if (!isValidPinFormat(pin)) {
    throw new Error(`PIN harus terdiri dari tepat ${PIN_LENGTH} digit angka.`);
  }
  return bcrypt.hash(pin, rounds);
}

export async function verifyPin(pin: string, hash: string): Promise<boolean> {
  if (!isValidPinFormat(pin)) return false;
  return bcrypt.compare(pin, hash);
}
