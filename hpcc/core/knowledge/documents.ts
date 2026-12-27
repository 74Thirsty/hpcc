import { createHash } from 'node:crypto';

export type KnowledgeAuthority = 'APPROVED' | 'DRAFT' | 'AWAITING_APPROVAL' | 'SUPERSEDED' | 'REVOKED';
export type KnowledgeSensitivity = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'RESTRICTED';

export interface KnowledgeDocumentInput {
  id: string;
  version: string;
  title: string;
  body: string;
  authority: KnowledgeAuthority;
  positionIds: string[];
  jurisdictions: string[];
  sensitivity: KnowledgeSensitivity;
  tags: string[];
  effectiveAt?: number;
  expiresAt?: number;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface KnowledgeDocument extends KnowledgeDocumentInput {
  digest: string;
}

const AUTHORITIES = new Set<KnowledgeAuthority>(['APPROVED', 'DRAFT', 'AWAITING_APPROVAL', 'SUPERSEDED', 'REVOKED']);
const SENSITIVITIES = new Set<KnowledgeSensitivity>(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const stringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(nonEmpty);

function canonicalContent(input: KnowledgeDocumentInput): string {
  return JSON.stringify([
    input.id,
    input.version,
    input.title,
    input.body,
    input.authority,
    [...input.positionIds].sort(),
    [...input.jurisdictions].sort(),
    input.sensitivity,
    [...input.tags].map((tag) => tag.trim().toLowerCase()).sort(),
    input.source ?? null,
  ]);
}

export function documentDigest(input: KnowledgeDocumentInput): string {
  return createHash('sha256').update(canonicalContent(input)).digest('hex');
}

function validateInput(input: unknown): asserts input is KnowledgeDocumentInput {
  if (!record(input)) throw new Error('invalid knowledge document');
  const item = input as Partial<KnowledgeDocumentInput>;
  if (!nonEmpty(item.id) || !nonEmpty(item.version) || !nonEmpty(item.title) || !nonEmpty(item.body) ||
      !AUTHORITIES.has(item.authority as KnowledgeAuthority) ||
      !stringArray(item.positionIds) || !stringArray(item.jurisdictions) ||
      !SENSITIVITIES.has(item.sensitivity as KnowledgeSensitivity) ||
      !Array.isArray(item.tags) || !item.tags.every((tag) => typeof tag === 'string' && tag.trim().length > 0)) {
    throw new Error('invalid knowledge document');
  }
  if (item.effectiveAt !== undefined && !Number.isFinite(item.effectiveAt)) throw new Error('invalid knowledge effective timestamp');
  if (item.expiresAt !== undefined && !Number.isFinite(item.expiresAt)) throw new Error('invalid knowledge expiry timestamp');
  if (item.effectiveAt !== undefined && item.expiresAt !== undefined && item.expiresAt <= item.effectiveAt) {
    throw new Error('knowledge expiry must be after effective time');
  }
  if (item.source !== undefined && !nonEmpty(item.source)) throw new Error('invalid knowledge source');
  if (item.metadata !== undefined && !record(item.metadata)) throw new Error('invalid knowledge metadata');
}

function copyDocument(document: KnowledgeDocument): KnowledgeDocument {
  return {
    ...document,
    positionIds: [...document.positionIds],
    jurisdictions: [...document.jurisdictions],
    tags: [...document.tags],
    ...(document.metadata ? { metadata: structuredClone(document.metadata) } : {}),
  };
}

export function createKnowledgeDocument(input: KnowledgeDocumentInput): KnowledgeDocument {
  validateInput(input);
  return copyDocument({
    ...input,
    positionIds: [...input.positionIds],
    jurisdictions: [...input.jurisdictions],
    tags: [...input.tags],
    ...(input.metadata === undefined ? {} : { metadata: structuredClone(input.metadata) }),
    digest: documentDigest(input),
  });
}

export function validateKnowledgeDocument(document: unknown): asserts document is KnowledgeDocument {
  validateInput(document);
  const item = document as KnowledgeDocument;
  if (!nonEmpty(item.digest) || item.digest !== documentDigest(item)) {
    throw new Error('knowledge document digest mismatch');
  }
}

export function verifyKnowledgeDocument(document: unknown): boolean {
  try {
    validateKnowledgeDocument(document);
    return true;
  } catch {
    return false;
  }
}

export function isDocumentEffective(document: KnowledgeDocument, now: number): boolean {
  validateKnowledgeDocument(document);
  if (!Number.isFinite(now)) throw new Error('knowledge clock is invalid');
  const effectiveAt = document.effectiveAt ?? Number.NEGATIVE_INFINITY;
  return effectiveAt <= now && (document.expiresAt === undefined || document.expiresAt > now);
}

export function copyKnowledgeDocument(document: KnowledgeDocument): KnowledgeDocument {
  validateKnowledgeDocument(document);
  return copyDocument(document);
}
