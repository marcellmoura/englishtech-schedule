import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const keyLength = 64;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);

  return `scrypt$32768$8$3$${salt.toString("hex")}$${key.toString("hex")}`;
}

export const dummyPasswordHash = `scrypt$32768$8$3$${"0".repeat(32)}$${"0".repeat(128)}`;

export async function verifyPassword(password: string, encodedHash: string) {
  const match = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encodedHash);
  if (!match) {
    return false;
  }

  const key = await deriveKey(password, Buffer.from(match[1], "hex"));

  return timingSafeEqual(key, Buffer.from(match[2], "hex"));
}
