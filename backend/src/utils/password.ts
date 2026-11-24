import bcrypt from 'bcryptjs';

/** bcrypt cost factor: 12 rounds — the standard secure default for password hashing. */
const BCRYPT_COST_FACTOR = 12;

/** Hashes a plaintext password. The plaintext is never stored or logged. */
export async function hashPassword(plaintextPassword: string): Promise<string> {
  return bcrypt.hash(plaintextPassword, BCRYPT_COST_FACTOR);
}

/** Compares a plaintext candidate against a stored hash. */
export async function verifyPassword(
  plaintextPassword: string,
  passwordHash: string,
): Promise<boolean> {
  return bcrypt.compare(plaintextPassword, passwordHash);
}
