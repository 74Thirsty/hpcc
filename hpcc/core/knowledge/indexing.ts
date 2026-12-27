import {
  copyKnowledgeDocument,
  validateKnowledgeDocument,
  type KnowledgeDocument,
} from './documents.ts';

export interface KnowledgePosting {
  documentId: string;
  version: string;
  frequency: number;
  titleMatches: number;
  tagMatches: number;
}

export interface KnowledgeIndexStats {
  documents: number;
  terms: number;
  postings: number;
}

export interface KnowledgeIndex {
  upsert(document: KnowledgeDocument): void;
  remove(documentId: string): boolean;
  get(documentId: string): KnowledgeDocument | null;
  list(): KnowledgeDocument[];
  postings(term: string): KnowledgePosting[];
  stats(): KnowledgeIndexStats;
}

export function tokenizeKnowledgeText(text: string): string[] {
  if (typeof text !== 'string') throw new Error('knowledge text must be a string');
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && token.length <= 64)
    .slice(0, 20_000);
  return [...new Set(tokens)].sort();
}

interface TermEntry {
  frequency: number;
  titleMatches: number;
  tagMatches: number;
}

interface IndexedDocument {
  document: KnowledgeDocument;
  terms: Map<string, TermEntry>;
  orderedTerms: string[];
}

function buildEntries(document: KnowledgeDocument): IndexedDocument {
  const body = tokenizeKnowledgeText(document.body);
  const title = new Set(tokenizeKnowledgeText(document.title));
  const tags = new Set(tokenizeKnowledgeText(document.tags.join(' ')));
  const terms = new Map<string, TermEntry>();
  for (const term of body) {
    terms.set(term, {
      frequency: 1,
      titleMatches: title.has(term) ? 1 : 0,
      tagMatches: tags.has(term) ? 1 : 0,
    });
  }
  for (const term of title) {
    const current = terms.get(term);
    if (current) current.titleMatches = 1;
    else terms.set(term, { frequency: 1, titleMatches: 1, tagMatches: tags.has(term) ? 1 : 0 });
  }
  for (const term of tags) {
    const current = terms.get(term);
    if (current) current.tagMatches = 1;
    else terms.set(term, { frequency: 1, titleMatches: title.has(term) ? 1 : 0, tagMatches: 1 });
  }
  return { document, terms, orderedTerms: [...terms.keys()].sort() };
}

/**
 * Deterministic scoped keyword index. It stores approved and unapproved
 * documents alike, but retrieval applies authority/scope/expiry filters.
 */
export function createKnowledgeIndex(initial: readonly KnowledgeDocument[] = []): KnowledgeIndex {
  if (!Array.isArray(initial)) throw new Error('knowledge documents must be an array');
  const documents = new Map<string, IndexedDocument>();
  const postings = new Map<string, Map<string, KnowledgePosting>>();

  function unindex(entry: IndexedDocument): void {
    for (const term of entry.orderedTerms) {
      const map = postings.get(term);
      if (!map) continue;
      map.delete(entry.document.id);
      if (map.size === 0) postings.delete(term);
    }
  }

  function index(entry: IndexedDocument): void {
    for (const term of entry.orderedTerms) {
      const map = postings.get(term) ?? new Map<string, KnowledgePosting>();
      const value = entry.terms.get(term)!;
      map.set(entry.document.id, {
        documentId: entry.document.id,
        version: entry.document.version,
        frequency: value.frequency,
        titleMatches: value.titleMatches,
        tagMatches: value.tagMatches,
      });
      postings.set(term, map);
    }
  }

  function upsert(document: KnowledgeDocument): void {
    validateKnowledgeDocument(document);
    const existing = documents.get(document.id);
    if (existing) unindex(existing);
    const entry = buildEntries(copyKnowledgeDocument(document));
    documents.set(document.id, entry);
    index(entry);
  }

  for (const document of initial) upsert(document);

  return {
    upsert,
    remove(documentId) {
      if (typeof documentId !== 'string' || documentId.trim().length === 0) {
        throw new Error('knowledge document id is required');
      }
      const existing = documents.get(documentId);
      if (!existing) return false;
      unindex(existing);
      documents.delete(documentId);
      return true;
    },
    get(documentId) {
      if (typeof documentId !== 'string' || documentId.trim().length === 0) {
        throw new Error('knowledge document id is required');
      }
      const entry = documents.get(documentId);
      return entry ? copyKnowledgeDocument(entry.document) : null;
    },
    list() {
      return [...documents.values()]
        .map((entry) => copyKnowledgeDocument(entry.document))
        .sort((left, right) => left.id.localeCompare(right.id));
    },
    postings(term) {
      if (typeof term !== 'string' || term.trim().length === 0) throw new Error('knowledge search term is required');
      const key = term.trim().toLowerCase();
      return [...(postings.get(key)?.values() ?? [])]
        .sort((left, right) => left.documentId.localeCompare(right.documentId))
        .map((posting) => ({ ...posting }));
    },
    stats() {
      let postingCount = 0;
      for (const map of postings.values()) postingCount += map.size;
      return { documents: documents.size, terms: postings.size, postings: postingCount };
    },
  };
}
