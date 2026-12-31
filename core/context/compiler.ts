export type ContextSourceDefinition = {
  id: string;
  version: string;
  layer: number;
  authority: 'APPROVED' | 'DRAFT' | 'AWAITING_APPROVAL' | 'SUPERSEDED' | 'REVOKED';
  required: boolean;
  text: string;
  positionIds: string[];
  jurisdictions: string[];
};

export type ContextAssignment = {
  id: string;
  positionId: string;
  jurisdiction: string;
  requiredSourceIds: string[];
  tokenBudget: number;
};

export type ContextManifestItem = { id: string; version: string; layer: number; tokenCount: number; digest?: string; loadReason?: string; inherited?: boolean };
export type ContextExclusion = { id: string; version: string; reason: 'not-requested' | 'out-of-scope' | 'not-approved' | 'budget' | 'duplicate' | 'conflict' | 'superseded' | 'stale' | 'invalidated'; detail?: string };
export type CompiledContext = {
  text: string;
  included: ContextManifestItem[];
  excluded: ContextExclusion[];
  totalTokens: number;
  compilerVersion: 'hpcc-context-v1';
};
export type TokenCounter = (text: string) => number;

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const validAuthority = new Set(['APPROVED', 'DRAFT', 'AWAITING_APPROVAL', 'SUPERSEDED', 'REVOKED']);

function render(sources: ContextSourceDefinition[]): string {
  return sources.map((source) => `[${source.id}@${source.version}]\n${source.text}`).join('\n\n');
}

function validateSource(source: ContextSourceDefinition): void {
  if (!source || !nonEmpty(source.id) || !nonEmpty(source.version) || !nonEmpty(source.text)) {
    throw new Error('invalid context source');
  }
  if (!Number.isInteger(source.layer) || source.layer < 0 || source.layer > 6) {
    throw new Error(`invalid context layer for ${source.id}`);
  }
  if (!validAuthority.has(source.authority) || typeof source.required !== 'boolean' ||
      !Array.isArray(source.positionIds) || !Array.isArray(source.jurisdictions) ||
      source.positionIds.some((value) => !nonEmpty(value)) || source.jurisdictions.some((value) => !nonEmpty(value))) {
    throw new Error(`invalid context authority metadata for ${source.id}`);
  }
}

function countTokensSafely(text: string, countTokens: TokenCounter): number {
  const count = countTokens(text);
  if (!Number.isInteger(count) || count < 0) throw new Error('token counter returned an invalid count');
  return count;
}

function inScope(source: ContextSourceDefinition, assignment: ContextAssignment): boolean {
  return (source.positionIds.length === 0 || source.positionIds.includes(assignment.positionId)) &&
    (source.jurisdictions.length === 0 || source.jurisdictions.includes(assignment.jurisdiction));
}

/**
 * Compile from registry-owned source definitions. The assignment can request
 * optional source IDs but cannot make a source mandatory or alter its authority.
 * `countTokens` must be the selected provider/model tokenizer for acceptance use.
 */
export function compileContext(
  registeredSources: readonly ContextSourceDefinition[],
  assignment: ContextAssignment,
  countTokens: TokenCounter,
): CompiledContext {
  if (!assignment || !nonEmpty(assignment.id) || !nonEmpty(assignment.positionId) ||
      !nonEmpty(assignment.jurisdiction) || !Array.isArray(assignment.requiredSourceIds) ||
      assignment.requiredSourceIds.some((id) => !nonEmpty(id)) ||
      new Set(assignment.requiredSourceIds).size !== assignment.requiredSourceIds.length ||
      !Number.isInteger(assignment.tokenBudget) || assignment.tokenBudget < 1 || typeof countTokens !== 'function') {
    throw new Error('invalid context assignment');
  }
  const byId = new Map<string, ContextSourceDefinition>();
  for (const source of registeredSources) {
    validateSource(source);
    if (byId.has(source.id)) throw new Error(`duplicate context source id: ${source.id}`);
    byId.set(source.id, source);
  }
  for (const requestedId of assignment.requiredSourceIds) {
    if (!byId.has(requestedId)) throw new Error(`unknown requested context source: ${requestedId}`);
  }

  const ordered = [...byId.values()].sort((a, b) => a.layer - b.layer || a.id.localeCompare(b.id));
  const includedSources: ContextSourceDefinition[] = [];
  const excluded: ContextExclusion[] = [];

  for (const source of ordered) {
    const selected = assignment.requiredSourceIds.includes(source.id);
    const applicable = inScope(source, assignment);
    if (!applicable) {
      excluded.push({ id: source.id, version: source.version, reason: 'out-of-scope' });
      continue;
    }
    if (source.required) {
      if (source.authority !== 'APPROVED') throw new Error(`mandatory source ${source.id} is not approved`);
      includedSources.push(source);
      continue;
    }
    if (!selected) {
      excluded.push({ id: source.id, version: source.version, reason: 'not-requested' });
      continue;
    }
    if (source.authority !== 'APPROVED') {
      excluded.push({ id: source.id, version: source.version, reason: 'not-approved' });
      continue;
    }
    includedSources.push(source);
  }

  const mandatory = includedSources.filter((source) => source.required);
  if (countTokensSafely(render(mandatory), countTokens) > assignment.tokenBudget) {
    throw new Error('mandatory context exceeds token budget');
  }
  let accepted = [...mandatory];
  for (const candidate of includedSources.filter((source) => !source.required)) {
    const proposed = [...accepted, candidate].sort((a, b) => a.layer - b.layer || a.id.localeCompare(b.id));
    if (countTokensSafely(render(proposed), countTokens) <= assignment.tokenBudget) accepted = proposed;
    else excluded.push({ id: candidate.id, version: candidate.version, reason: 'budget' });
  }
  accepted.sort((a, b) => a.layer - b.layer || a.id.localeCompare(b.id));
  const text = render(accepted);
  const totalTokens = countTokensSafely(text, countTokens);
  return {
    text,
    included: accepted.map((source) => ({
      id: source.id,
      version: source.version,
      layer: source.layer,
      tokenCount: countTokens(`[${source.id}@${source.version}]\n${source.text}`),
    })),
    excluded,
    totalTokens,
    compilerVersion: 'hpcc-context-v1',
  };
}
