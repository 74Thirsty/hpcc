import test from 'node:test';
import assert from 'node:assert/strict';
import { compileContext, type ContextSourceDefinition } from '../core/context/compiler.ts';

const tokenizer = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const sources: ContextSourceDefinition[] = [
  { id: 'owner-rules', version: '1', layer: 0, authority: 'APPROVED', required: true, text: 'owner rule', positionIds: [], jurisdictions: [] },
  { id: 'position-ops', version: '4', layer: 3, authority: 'APPROVED', required: false, text: 'position operations', positionIds: ['pos-a'], jurisdictions: ['desk:a'] },
  { id: 'unrelated', version: '2', layer: 5, authority: 'APPROVED', required: false, text: 'unrelated material', positionIds: ['pos-b'], jurisdictions: ['desk:b'] },
];
const assignment = { id: 'task-1', positionId: 'pos-a', jurisdiction: 'desk:a', requiredSourceIds: ['position-ops'], tokenBudget: 10 };

test('compiles approved mandatory authority plus requested in-scope context with versioned provenance', () => {
  const result = compileContext(sources, assignment, tokenizer);
  assert.deepEqual(result.included.map((item) => item.id), ['owner-rules', 'position-ops']);
  assert.deepEqual(result.included.map((item) => item.version), ['1', '4']);
  assert.equal(result.totalTokens, 6);
  assert.equal(result.compilerVersion, 'hpcc-context-v1');
});

test('excludes unrequested and out-of-jurisdiction optional context with reasons', () => {
  const result = compileContext(sources, { ...assignment, requiredSourceIds: [] }, tokenizer);
  assert.deepEqual(result.excluded.map((item) => [item.id, item.reason]), [
    ['position-ops', 'not-requested'], ['unrelated', 'out-of-scope'],
  ]);
});

test('fails closed when mandatory context is not approved', () => {
  const bad: ContextSourceDefinition[] = [{ ...sources[0], authority: 'DRAFT' }, ...sources.slice(1)];
  assert.throws(() => compileContext(bad, assignment, tokenizer), /mandatory source.*not approved/i);
});

test('fails closed when mandatory context exceeds the measured token budget', () => {
  assert.throws(() => compileContext(sources, { ...assignment, tokenBudget: 1 }, tokenizer), /mandatory context exceeds token budget/i);
});

test('rejects an invalid token-counter result instead of treating it as free budget', () => {
  const invalidCounter = (text: string) =>
    text.includes('owner-rules@1') && !text.includes('position-ops@4') ? -1 : 0;
  assert.throws(() => compileContext(sources, assignment, invalidCounter), /token counter returned an invalid count/i);
});

test('does not accept task-supplied mandatory flags as authority', () => {
  const forged = { ...assignment, requiredSourceIds: [], mandatory: true };
  const result = compileContext(sources, forged, tokenizer);
  assert.deepEqual(result.included.map((item) => item.id), ['owner-rules']);
});
