export type DiagnosticStatus = 'OK' | 'DEGRADED' | 'BLOCKED' | 'UNKNOWN';

export interface DiagnosticCheck {
  id: string;
  category: string;
  status: DiagnosticStatus;
  message: string;
  checkedAt: number;
  detail?: Record<string, unknown>;
}

export interface DiagnosticReport {
  generatedAt: number;
  status: DiagnosticStatus;
  counts: Record<DiagnosticStatus, number>;
  checks: DiagnosticCheck[];
}

const STATUSES = new Set<DiagnosticStatus>(['OK', 'DEGRADED', 'BLOCKED', 'UNKNOWN']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function validateCheck(check: unknown): asserts check is DiagnosticCheck {
  if (typeof check !== 'object' || check === null || Array.isArray(check)) throw new Error('invalid diagnostic check');
  const item = check as Partial<DiagnosticCheck>;
  if (!nonEmpty(item.id) || !nonEmpty(item.category) || !STATUSES.has(item.status as DiagnosticStatus) ||
      !nonEmpty(item.message) || typeof item.checkedAt !== 'number' || !Number.isFinite(item.checkedAt) ||
      (item.detail !== undefined && (typeof item.detail !== 'object' || item.detail === null || Array.isArray(item.detail)))) {
    throw new Error('invalid diagnostic check');
  }
}

function copyCheck(check: DiagnosticCheck): DiagnosticCheck {
  return { ...check, ...(check.detail ? { detail: structuredClone(check.detail) } : {}) };
}

function reportStatus(checks: readonly DiagnosticCheck[]): DiagnosticStatus {
  if (checks.some((check) => check.status === 'BLOCKED')) return 'BLOCKED';
  if (checks.some((check) => check.status === 'DEGRADED' || check.status === 'UNKNOWN')) return 'DEGRADED';
  return 'OK';
}

export function createDiagnosticReport(checks: readonly DiagnosticCheck[], generatedAt = Date.now()): DiagnosticReport {
  if (!Array.isArray(checks) || !Number.isFinite(generatedAt)) throw new Error('invalid diagnostic report input');
  const ids = new Set<string>();
  const copied = checks.map((check) => {
    validateCheck(check);
    if (ids.has(check.id)) throw new Error(`duplicate diagnostic check id: ${check.id}`);
    ids.add(check.id);
    return copyCheck(check);
  }).sort((left, right) => left.category.localeCompare(right.category) || left.id.localeCompare(right.id));
  const counts: Record<DiagnosticStatus, number> = { OK: 0, DEGRADED: 0, BLOCKED: 0, UNKNOWN: 0 };
  for (const check of copied) counts[check.status] += 1;
  return { generatedAt, status: reportStatus(copied), counts, checks: copied };
}

export interface DiagnosticCollector {
  record(check: DiagnosticCheck): DiagnosticCheck;
  remove(id: string): boolean;
  report(generatedAt?: number): DiagnosticReport;
}

export function createDiagnosticCollector(initial: readonly DiagnosticCheck[] = []): DiagnosticCollector {
  if (!Array.isArray(initial)) throw new Error('diagnostic checks must be an array');
  const checks = new Map<string, DiagnosticCheck>();
  function insert(check: DiagnosticCheck): DiagnosticCheck {
    validateCheck(check);
    if (checks.has(check.id)) throw new Error(`duplicate diagnostic check id: ${check.id}`);
    const stored = copyCheck(check);
    checks.set(check.id, stored);
    return copyCheck(stored);
  }
  for (const check of initial) insert(check);
  return {
    record(check) {
      validateCheck(check);
      const stored = copyCheck(check);
      checks.set(check.id, stored);
      return copyCheck(stored);
    },
    remove(id) {
      if (!nonEmpty(id)) throw new Error('diagnostic check id is required');
      return checks.delete(id);
    },
    report(generatedAt = Date.now()) {
      return createDiagnosticReport([...checks.values()], generatedAt);
    },
  };
}
