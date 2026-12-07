// Usage: node scripts/hash-password.mjs "my password"
// Prints NOOK_PASSWORD_HASH and a fresh NOOK_SECRET to paste into .env.local
import { randomBytes, scryptSync } from "node:crypto";

const pw = process.argv[2];
if (!pw || pw.length < 8) {
  console.error('Pick a password of at least 8 characters:  node scripts/hash-password.mjs "your password here"');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(pw, salt, 32);
console.log(`NOOK_PASSWORD_HASH=scrypt.${salt.toString("base64url")}.${hash.toString("base64url")}`);
console.log(`NOOK_SECRET=${randomBytes(32).toString("hex")}`);
