import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../utils/password';

describe('password hashing', () => {
  it('hashes a password and verifies the correct candidate', async () => {
    const passwordHash = await hashPassword('StrongPass1');

    expect(passwordHash).not.toBe('StrongPass1');
    expect(await verifyPassword('StrongPass1', passwordHash)).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const passwordHash = await hashPassword('StrongPass1');

    expect(await verifyPassword('WrongPass1', passwordHash)).toBe(false);
  });

  it('produces a different hash for the same password (salted)', async () => {
    const firstHash = await hashPassword('StrongPass1');
    const secondHash = await hashPassword('StrongPass1');

    expect(firstHash).not.toBe(secondHash);
    expect(await verifyPassword('StrongPass1', firstHash)).toBe(true);
    expect(await verifyPassword('StrongPass1', secondHash)).toBe(true);
  });
});
