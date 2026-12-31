import { appendFile, readFile } from 'node:fs/promises';

export type ExecutionState = 'authorized' | 'completed' | 'denied' | 'failed';

export type ExecutionEvent = {
  executionId: string;
  sequence: number;
  state: ExecutionState;
  positionId: string;
  capability: string;
  authorization: 'allow' | 'deny';
  contextSourceIds: string[];
};

const states = new Set<ExecutionState>(['authorized', 'completed', 'denied', 'failed']);
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

function validateEvent(raw: unknown, line: number): ExecutionEvent {
  const value = raw as Partial<ExecutionEvent> | null;
  if (
    !value || typeof value !== 'object' ||
    !nonEmpty(value.executionId) || !Number.isInteger(value.sequence) || (value.sequence as number) < 1 ||
    !states.has(value.state as ExecutionState) || !nonEmpty(value.positionId) || !nonEmpty(value.capability) ||
    !['allow', 'deny'].includes(value.authorization as string) ||
    !Array.isArray(value.contextSourceIds) || value.contextSourceIds.some((id) => !nonEmpty(id))
  ) throw new Error(`invalid execution event at line ${line}`);
  if ((value.state === 'denied') !== (value.authorization === 'deny')) {
    throw new Error(`invalid authorization/state pairing at line ${line}`);
  }
  return value as ExecutionEvent;
}

function validateHistory(events: ExecutionEvent[]): void {
  const byExecution = new Map<string, ExecutionEvent[]>();
  for (const event of events) byExecution.set(event.executionId, [...(byExecution.get(event.executionId) ?? []), event]);
  for (const [executionId, rows] of byExecution) {
    for (let index = 0; index < rows.length; index += 1) {
      const current = rows[index];
      const prior = rows[index - 1];
      if (current.sequence !== index + 1) throw new Error(`sequence must increase by one for ${executionId}`);
      if (!prior) {
        if (current.state !== 'authorized' && current.state !== 'denied') throw new Error('invalid initial state');
        continue;
      }
      if (prior.state === 'denied' || prior.state === 'completed' || prior.state === 'failed') {
        throw new Error('terminal execution state');
      }
      if (prior.positionId !== current.positionId || prior.capability !== current.capability ||
        prior.authorization !== current.authorization ||
        JSON.stringify(prior.contextSourceIds) !== JSON.stringify(current.contextSourceIds)) {
        throw new Error('execution identity changed');
      }
      if (prior.state !== 'authorized' || (current.state !== 'completed' && current.state !== 'failed')) {
        throw new Error('invalid execution state transition');
      }
    }
  }
}

export type JournalInspection = {
  replaySafe: boolean;
  validRecordCount: number;
  lastValidByteOffset: number;
  tail: 'none' | 'unterminated' | 'malformed';
  issueLine: number | null;
};

/** Read-only recovery diagnosis; it never repairs or changes the journal. */
export async function inspectExecutionJournal(path: string): Promise<JournalInspection> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') {
      return { replaySafe: true, validRecordCount: 0, lastValidByteOffset: 0, tail: 'none', issueLine: null };
    }
    throw error;
  }
  if (!raw.trim()) {
    return { replaySafe: true, validRecordCount: 0, lastValidByteOffset: 0, tail: 'none', issueLine: null };
  }

  const lines = raw.split('\n');
  const hasTerminatingNewline = raw.endsWith('\n');
  const completeLineCount = lines.length - 1;
  const events: ExecutionEvent[] = [];
  let lastValidByteOffset = 0;
  for (let index = 0; index < completeLineCount; index += 1) {
    try {
      const event = validateEvent(JSON.parse(lines[index]), index + 1);
      const next = [...events, event];
      validateHistory(next);
      events.push(event);
      lastValidByteOffset += new TextEncoder().encode(lines[index]).length + 1;
    } catch {
      return {
        replaySafe: false,
        validRecordCount: events.length,
        lastValidByteOffset,
        tail: 'malformed',
        issueLine: index + 1,
      };
    }
  }

  if (!hasTerminatingNewline) {
    return {
      replaySafe: false,
      validRecordCount: events.length,
      lastValidByteOffset,
      tail: 'unterminated',
      issueLine: lines.length,
    };
  }
  return {
    replaySafe: true,
    validRecordCount: events.length,
    lastValidByteOffset,
    tail: 'none',
    issueLine: null,
  };
}

export async function readExecutionEvents(path: string): Promise<ExecutionEvent[]> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return [];
    throw error;
  }
  if (!raw.trim()) return [];
  const events = raw.trimEnd().split('\n').map((line, index) => {
    try {
      return validateEvent(JSON.parse(line), index + 1);
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`invalid execution event at line ${index + 1}`);
      throw error;
    }
  });
  validateHistory(events);
  return events;
}

const appendQueues = new Map<string, Promise<void>>();

/** Append-only local pilot journal; writes are serialized in this process only. */
export async function appendExecutionEvent(path: string, rawEvent: ExecutionEvent): Promise<void> {
  const previous = appendQueues.get(path) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  appendQueues.set(path, current);
  await previous;
  try {
    const inspection = await inspectExecutionJournal(path);
    if (!inspection.replaySafe) throw new Error('execution journal is not replay-safe; append refused');
    const event = validateEvent(rawEvent, 1);
    const prior = await readExecutionEvents(path);
    validateHistory([...prior, event]);
    await appendFile(path, `${JSON.stringify(event)}\n`, { encoding: 'utf8', flag: 'a' });
  } finally {
    release();
    if (appendQueues.get(path) === current) appendQueues.delete(path);
  }
}
