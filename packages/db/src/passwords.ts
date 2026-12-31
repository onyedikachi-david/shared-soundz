import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt, because every host we run on has it, so accounts keep working after a move
const COST = { N: 2 ** 15, r: 8, p: 3 };
const KEY_BYTES = 32;

const derive = (password: string, salt: Buffer, length: number, cost: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, length, { ...cost, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, KEY_BYTES, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

/** Never throws: locked accounts hold a value that is not a real hash. */
export async function passwordMatches(password: string, hash: string): Promise<boolean> {
  try {
    // Accounts created by earlier versions
    if (hash.startsWith("$argon2")) return await Bun.password.verify(password, hash);
    const [kind, N, r, p, salt, key] = hash.split("$");
    if (kind !== "scrypt" || !salt || !key) return false;
    const expected = Buffer.from(key, "base64");
    const cost = { N: Number(N), r: Number(r), p: Number(p) };
    const actual = await derive(password, Buffer.from(salt, "base64"), expected.length, cost);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
