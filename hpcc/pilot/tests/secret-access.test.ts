import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getScopedSecret, buildSopsArgs, decryptSopsJson, type SecretAccessPorts } from '../src/secret-access.ts';

const request = { organizationId: 'stratagem', positionId: 'trading/analyst', consumerId: 'runtime/trader', secretName: 'market-data-token' };
const secretRoot = await mkdtemp(join(tmpdir(), 'hpcc-sops-root-'));
const encryptedFile = join(secretRoot, 'tenant.enc.json');
await writeFile(encryptedFile, '{"encrypted":"fixture-only"}', { mode: 0o600 });
after(async () => rm(secretRoot, { recursive: true, force: true }));

function ports(overrides: Partial<SecretAccessPorts> = {}): SecretAccessPorts {
  return {
    secretRoot,
    identity: { authenticate: async (consumerId) => ({ authenticated: true, consumerId }) },
    catalog: { resolve: async () => ({ backend: 'sops-age', encryptedFile, keyPath: ['providers', 'market', 'token'], version: 'v1' }) },
    policy: { authorize: async () => true },
    decryptor: { decryptJson: async () => ({ providers: { market: { token: 'test-secret-value' } } }) },
    ...overrides,
  };
}

test('uses explicit JSON SOPS decrypt arguments and requires an absolute encrypted-file path', () => {
  assert.deepEqual(buildSopsArgs('/secure/tenant.enc.json'), [
    'decrypt', '--input-type', 'json', '--output-type', 'json', '/secure/tenant.enc.json',
  ]);
  assert.throws(() => buildSopsArgs('tenant.enc.json'), /sops_decrypt_failed/);
});

test('returns only a specifically scoped secret from the approved encrypted source', async () => {
  const secret = await getScopedSecret(request, ports());
  assert.equal(secret, 'test-secret-value');
});

test('rejects encrypted files outside the configured root, including symlink escapes, before decryption', async () => {
  const outsideRoot = await mkdtemp(join(tmpdir(), 'hpcc-sops-outside-'));
  const outsideFile = join(outsideRoot, 'outside.enc.json');
  const linkedFile = join(secretRoot, 'link.enc.json');
  let decryptCalls = 0;
  try {
    await writeFile(outsideFile, '{"encrypted":"fixture-only"}', { mode: 0o600 });
    await symlink(outsideFile, linkedFile);
    const decryptor = { decryptJson: async () => { decryptCalls += 1; return {}; } };
    assert.equal(await getScopedSecret(request, ports({
      catalog: { resolve: async () => ({ backend: 'sops-age', encryptedFile: outsideFile, keyPath: ['token'], version: 'v1' }) },
      decryptor,
    })), null);
    assert.equal(await getScopedSecret(request, ports({
      catalog: { resolve: async () => ({ backend: 'sops-age', encryptedFile: linkedFile, keyPath: ['token'], version: 'v1' }) },
      decryptor,
    })), null);
    assert.equal(decryptCalls, 0);
  } finally {
    await rm(outsideRoot, { recursive: true, force: true });
    await rm(linkedFile, { force: true });
  }
});

test('denies identity, policy, and catalog mismatches before decryption', async () => {
  let decryptCalls = 0;
  const base = ports({ decryptor: { decryptJson: async () => { decryptCalls++; return {}; } } });
  const noIdentity = await getScopedSecret(request, ports({
    identity: { authenticate: async () => ({ authenticated: false, consumerId: null }) },
  }));
  assert.equal(noIdentity, null);
  const noPolicy = await getScopedSecret(request, ports({ policy: { authorize: async () => false } }));
  assert.equal(noPolicy, null);
  const wrongOrg = await getScopedSecret(request, ports({
    catalog: { resolve: async () => ({ backend: 'sops-age', encryptedFile: '/secure/other.enc.json', keyPath: ['token'], version: 'v1' }) },
  }));
  assert.equal(wrongOrg, null);
  await getScopedSecret(request, base);
  assert.equal(decryptCalls, 1);
});

test('fails closed on missing key, malformed secret value, or decrypt errors without returning details', async () => {
  const missing = await getScopedSecret(request, ports({ decryptor: { decryptJson: async () => ({ providers: {} }) } }));
  assert.equal(missing, null);
  const malformed = await getScopedSecret(request, ports({ decryptor: { decryptJson: async () => ({ providers: { market: { token: 7 } } }) } }));
  assert.equal(malformed, null);
  const failed = await getScopedSecret(request, ports({ decryptor: { decryptJson: async () => { throw new Error('plaintext MUST NOT escape'); } } }));
  assert.equal(failed, null);
});
