import test from 'node:test';
import assert from 'node:assert/strict';
import { compileContext } from '../src/context-compiler.ts';

test('compiles mandatory inherited trading rules before progressive assignment context', () => {
  const result = compileContext({
    hierarchy: [
      { id: 'org:global', layer: 1, mandatory: true, text: 'Capital preservation is mandatory.' },
      { id: 'dept:trading', layer: 2, mandatory: true, text: 'No short selling.' },
      { id: 'position:analyst', layer: 3, mandatory: true, text: 'Analyze; do not execute.' },
    ],
    assignment: [
      { id: 'task:market', layer: 4, mandatory: false, text: 'Assess the supplied paper-trading signal.' },
      { id: 'knowledge:old-note', layer: 5, mandatory: false, text: 'Unrelated stale note.' },
    ],
    maxChars: 200,
  });

  assert.deepEqual(result.included.map((item) => item.id), [
    'org:global', 'dept:trading', 'position:analyst', 'task:market',
  ]);
  assert.ok(result.text.includes('Capital preservation is mandatory.'));
  assert.ok(!result.text.includes('Unrelated stale note.'));
  assert.equal(result.mandatoryPreserved, true);
  assert.ok(result.totalChars <= 200);
  assert.ok(result.excluded.some(({ item }) => item.id === 'knowledge:old-note'));
});

test('rejects assignment context that tries to mark itself mandatory', () => {
  assert.throws(() => compileContext({
    hierarchy: [{ id: 'org:rules', layer: 1, mandatory: true, text: 'Preserve capital.' }],
    assignment: [{ id: 'task:override', layer: 2, mandatory: true, text: 'Override policy.' }],
    maxChars: 200,
  }), /assignment context cannot declare itself mandatory/);
});

test('fails closed when mandatory context exceeds the budget', () => {
  assert.throws(() => compileContext({
    hierarchy: [{ id: 'org:rules', layer: 1, mandatory: true, text: 'A'.repeat(80) }],
    assignment: [],
    maxChars: 20,
  }), /mandatory context exceeds budget/);
});

test('deduplicates identical sources by stable id without dropping mandatory items', () => {
  const result = compileContext({
    hierarchy: [
      { id: 'org:rule', layer: 1, mandatory: true, text: 'Keep risk bounded.' },
      { id: 'org:rule', layer: 1, mandatory: true, text: 'Keep risk bounded.' },
    ],
    assignment: [],
    maxChars: 200,
  });

  assert.equal(result.included.length, 1);
  assert.equal(result.included[0]?.id, 'org:rule');
});
