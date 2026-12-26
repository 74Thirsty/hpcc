import { execFile as execFileCallback } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';

const execFile = promisify(execFileCallback);

export type SecretRequest = { organizationId: string; positionId: string; consumerId: string; secretName: string };
export type SecretBinding = { backend: 'sops-age'; encryptedFile: string; keyPath: string[]; version: string };
export type SecretAccessPorts = {
  secretRoot: string;
  identity: { authenticate(consumerId: string): Promise<{ authenticated: boolean; consumerId: string | null }> };
  catalog: { resolve(request: SecretRequest): Promise<SecretBinding | null> };
  policy: { authorize(request: SecretRequest, binding: SecretBinding): Promise<boolean> };
  decryptor: { decryptJson(encryptedFile: string): Promise<unknown> };
};

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
function lookup(root: unknown, keys: string[]): unknown {
  let value = root;
  for (const key of keys) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function isWithinRoot(root: string, target: string): Promise<boolean> {
  if (!path.isAbsolute(root) || !path.isAbsolute(target)) return Promise.resolve(false);
  return Promise.all([realpath(root), realpath(target)]).then(([resolvedRoot, resolvedTarget]) => {
    const relative = path.relative(resolvedRoot, resolvedTarget);
    return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  }).catch(() => false);
}

/** Fail-closed, least-privilege lookup. Returns only one named secret; errors are redacted. */
export async function getScopedSecret(request: SecretRequest, ports: SecretAccessPorts): Promise<string | null> {
  if (![request?.organizationId, request?.positionId, request?.consumerId, request?.secretName].every(nonEmpty)) return null;
  try {
    const identity = await ports.identity.authenticate(request.consumerId);
    if (!identity.authenticated || identity.consumerId !== request.consumerId) return null;
    const binding = await ports.catalog.resolve(request);
    if (!binding || binding.backend !== 'sops-age' || !path.isAbsolute(binding.encryptedFile) ||
      !nonEmpty(binding.version) || !Array.isArray(binding.keyPath) || !binding.keyPath.length ||
      !binding.keyPath.every(nonEmpty)) return null;
    if (!await ports.policy.authorize(request, binding)) return null;
    if (!await isWithinRoot(ports.secretRoot, binding.encryptedFile)) return null;
    const document = await ports.decryptor.decryptJson(binding.encryptedFile);
    const value = lookup(document, binding.keyPath);
    return typeof value === 'string' && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function buildSopsArgs(encryptedFile: string): string[] {
  if (!path.isAbsolute(encryptedFile)) throw new Error('sops_decrypt_failed');
  return ['decrypt', '--input-type', 'json', '--output-type', 'json', encryptedFile];
}

/** SOPS CLI adapter: no shell, no stderr/plaintext in errors; still requires trusted auth/policy ports. */
export async function decryptSopsJson(
  encryptedFile: string,
  options: { executable?: string; timeoutMs?: number; maxBytes?: number } = {},
): Promise<unknown> {
  let args: string[];
  try { args = buildSopsArgs(encryptedFile); } catch { throw new Error('sops_decrypt_failed'); }
  const executable = options.executable ?? 'sops';
  const timeout = options.timeoutMs ?? 5_000;
  const maxBuffer = options.maxBytes ?? 1_048_576;
  if (!Number.isInteger(timeout) || timeout < 1 || !Number.isInteger(maxBuffer) || maxBuffer < 1) {
    throw new Error('sops_decrypt_failed');
  }
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME };
  if (process.env.SOPS_AGE_KEY_FILE) env.SOPS_AGE_KEY_FILE = process.env.SOPS_AGE_KEY_FILE;
  try {
    const { stdout } = await execFile(executable, args, {
      encoding: 'utf8', timeout, maxBuffer, windowsHide: true, env,
    });
    return JSON.parse(stdout);
  } catch {
    throw new Error('sops_decrypt_failed');
  }
}
