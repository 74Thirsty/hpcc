export {
  copyKnowledgeDocument,
  createKnowledgeDocument,
  documentDigest,
  isDocumentEffective,
  validateKnowledgeDocument,
  verifyKnowledgeDocument,
} from './documents.ts';
export type {
  KnowledgeAuthority,
  KnowledgeDocument,
  KnowledgeDocumentInput,
  KnowledgeSensitivity,
} from './documents.ts';
export { createKnowledgeIndex, tokenizeKnowledgeText } from './indexing.ts';
export type { KnowledgeIndex, KnowledgeIndexStats, KnowledgePosting } from './indexing.ts';
export { retrieveKnowledge } from './retrieval.ts';
export type {
  KnowledgeExclusion,
  KnowledgeRetrievalQuery,
  KnowledgeRetrievalResult,
  KnowledgeSearchHit,
} from './retrieval.ts';
export { createMemoryStore } from './memory.ts';
export type {
  MemoryKind,
  MemoryRecord,
  MemoryRecordInput,
  MemoryScope,
  MemoryStore,
  MemoryStoreOptions,
} from './memory.ts';
export { consolidateMemory } from './consolidation.ts';
export type {
  ConsolidatedMemory,
  ConsolidationOptions,
  ConsolidationResult,
} from './consolidation.ts';
