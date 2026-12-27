import {
  isDocumentEffective,
  type KnowledgeAuthority,
  type KnowledgeDocument,
  type KnowledgeSensitivity,
} from './documents.ts';
import { tokenizeKnowledgeText, type KnowledgeIndex } from './indexing.ts';

export interface KnowledgeRetrievalQuery {
  positionId: string;
  jurisdiction: string;
  text: string;
  tags?: readonly string[];
  limit?: number;
  sensitivityCeiling?: KnowledgeSensitivity;
  asOf?: number;
  now?: number;
}

export interface KnowledgeSearchHit {
  documentId: string;
  version: string;
  title: string;
  digest: string;
  authority: KnowledgeAuthority;
  sensitivity: KnowledgeSensitivity;
  score: number;
  matchedTerms: string[];
  titleMatches: string[];
  tagMatches: string[];
  snippet: string;
  provenance: {
    documentId: string;
    version: string;
    digest: string;
    source?: string;
  };
}

export interface KnowledgeExclusion {
  documentId: string;
  version: string;
  reason:
    | 'not_approved'
    | 'out_of_scope_position'
    | 'out_of_scope_jurisdiction'
    | 'not_yet_effective'
    | 'expired'
    | 'sensitivity_exceeds_ceiling'
    | 'no_term_match'
    | 'tag_filter_mismatch';
}

export interface KnowledgeRetrievalResult {
  positionId: string;
  jurisdiction: string;
  retrievedAt: number;
  hits: KnowledgeSearchHit[];
  excluded: KnowledgeExclusion[];
  considered: number;
  truncated: boolean;
  /** Retrieval supplies evidence only and never authorizes an action. */
  authorization: 'NOT_GRANTED';
}

const SENSITIVITY_RANK: Readonly<Record<KnowledgeSensitivity, number>> = {
  PUBLIC: 0,
  INTERNAL: 1,
  CONFIDENTIAL: 2,
  RESTRICTED: 3,
};
const MAX_LIMIT = 50;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function snippetFor(body: string, terms: readonly string[]): string {
  const normalized = body.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 220) return normalized;
  const lower = normalized.toLowerCase();
  let position = -1;
  for (const term of terms) {
    position = lower.indexOf(term);
    if (position >= 0) break;
  }
  if (position < 0) return `${normalized.slice(0, 217)}...`;
  const start = Math.max(0, position - 80);
  const end = Math.min(normalized.length, start + 218);
  return `${start > 0 ? '...' : ''}${normalized.slice(start, end)}${end < normalized.length ? '...' : ''}`;
}

export function retrieveKnowledge(index: KnowledgeIndex, query: KnowledgeRetrievalQuery): KnowledgeRetrievalResult {
  if (!index || typeof index.list !== 'function') throw new Error('knowledge index is required');
  if (!query || !nonEmpty(query.positionId) || !nonEmpty(query.jurisdiction) || !nonEmpty(query.text)) {
    throw new Error('knowledge retrieval requires position, jurisdiction and query text');
  }
  if (query.tags !== undefined && (!Array.isArray(query.tags) || query.tags.some((tag) => !nonEmpty(tag)))) {
    throw new Error('invalid knowledge tag filter');
  }
  const limit = query.limit ?? 5;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new Error('invalid knowledge retrieval limit');
  const ceiling = query.sensitivityCeiling ?? 'INTERNAL';
  if (!Object.hasOwn(SENSITIVITY_RANK, ceiling)) throw new Error('invalid knowledge sensitivity ceiling');
  if (query.asOf !== undefined && !Number.isFinite(query.asOf)) throw new Error('invalid knowledge asOf timestamp');
  const retrievedAt = query.now ?? Date.now();
  if (!Number.isFinite(retrievedAt)) throw new Error('knowledge retrieval clock is invalid');
  const asOf = query.asOf ?? retrievedAt;
  const queryTerms = tokenizeKnowledgeText(query.text);
  if (queryTerms.length === 0) throw new Error('knowledge query has no searchable terms');
  const queryTags = new Set((query.tags ?? []).map((tag) => tag.trim().toLowerCase()));
  const hits: KnowledgeSearchHit[] = [];
  const excluded: KnowledgeExclusion[] = [];
  const documents: KnowledgeDocument[] = index.list();
  for (const document of documents) {
    const base = { documentId: document.id, version: document.version };
    if (document.authority !== 'APPROVED') {
      excluded.push({ ...base, reason: 'not_approved' });
      continue;
    }
    if (document.positionIds.length > 0 && !document.positionIds.includes(query.positionId)) {
      excluded.push({ ...base, reason: 'out_of_scope_position' });
      continue;
    }
    if (document.jurisdictions.length > 0 && !document.jurisdictions.includes(query.jurisdiction)) {
      excluded.push({ ...base, reason: 'out_of_scope_jurisdiction' });
      continue;
    }
    if (document.effectiveAt !== undefined && document.effectiveAt > asOf) {
      excluded.push({ ...base, reason: 'not_yet_effective' });
      continue;
    }
    if (!isDocumentEffective(document, asOf)) {
      excluded.push({ ...base, reason: 'expired' });
      continue;
    }
    if (SENSITIVITY_RANK[document.sensitivity] > SENSITIVITY_RANK[ceiling]) {
      excluded.push({ ...base, reason: 'sensitivity_exceeds_ceiling' });
      continue;
    }
    if (queryTags.size > 0) {
      const documentTags = new Set(document.tags.map((tag) => tag.trim().toLowerCase()));
      if (![...queryTags].some((tag) => documentTags.has(tag))) {
        excluded.push({ ...base, reason: 'tag_filter_mismatch' });
        continue;
      }
    }
    const matchedTerms: string[] = [];
    const titleMatches: string[] = [];
    const tagMatches: string[] = [];
    let score = 0;
    const titleTokens = new Set(tokenizeKnowledgeText(document.title));
    const tagTokens = new Set(tokenizeKnowledgeText(document.tags.join(' ')));
    for (const term of queryTerms) {
      const posting = index.postings(term).find((item) => item.documentId === document.id);
      if (!posting) continue;
      matchedTerms.push(term);
      score += 1 + posting.frequency;
      if (titleTokens.has(term) || posting.titleMatches > 0) {
        titleMatches.push(term);
        score += 2;
      }
      if (tagTokens.has(term) || posting.tagMatches > 0) {
        tagMatches.push(term);
        score += 1;
      }
    }
    if (matchedTerms.length === 0) {
      excluded.push({ ...base, reason: 'no_term_match' });
      continue;
    }
    hits.push({
      documentId: document.id,
      version: document.version,
      title: document.title,
      digest: document.digest,
      authority: document.authority,
      sensitivity: document.sensitivity,
      score,
      matchedTerms,
      titleMatches,
      tagMatches,
      snippet: snippetFor(document.body, matchedTerms),
      provenance: {
        documentId: document.id,
        version: document.version,
        digest: document.digest,
        ...(document.source === undefined ? {} : { source: document.source }),
      },
    });
  }
  hits.sort((left, right) => right.score - left.score || left.documentId.localeCompare(right.documentId));
  return {
    positionId: query.positionId,
    jurisdiction: query.jurisdiction,
    retrievedAt,
    hits: hits.slice(0, limit),
    excluded: excluded.sort((left, right) => left.documentId.localeCompare(right.documentId)),
    considered: documents.length,
    truncated: hits.length > limit,
    authorization: 'NOT_GRANTED',
  };
}
