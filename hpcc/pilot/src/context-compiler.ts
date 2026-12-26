export type ContextItem = {
  id: string;
  layer: number;
  mandatory: boolean;
  text: string;
};

export type CompileContextInput = {
  hierarchy: ContextItem[];
  assignment: ContextItem[];
  maxChars: number;
};

export type ExcludedContextItem = {
  item: ContextItem;
  reason: 'duplicate' | 'budget';
};

export type CompiledContext = {
  text: string;
  included: ContextItem[];
  excluded: ExcludedContextItem[];
  totalChars: number;
  mandatoryPreserved: true;
};

function validateItem(item: ContextItem): void {
  if (!item.id.trim()) throw new Error('context item id must not be empty');
  if (!Number.isInteger(item.layer) || item.layer < 0) {
    throw new Error(`invalid context layer for ${item.id}`);
  }
  if (!item.text.trim()) throw new Error(`context item text must not be empty: ${item.id}`);
}

function render(items: ContextItem[]): string {
  return items.map((item) => `[${item.id}]\n${item.text}`).join('\n\n');
}

/**
 * Compile mandatory inherited context first, then add applicable optional
 * context in deterministic order while preserving a strict character budget.
 * This pilot compiler is pure and has no broker/runtime side effects.
 */
export function compileContext(input: CompileContextInput): CompiledContext {
  if (!Number.isInteger(input.maxChars) || input.maxChars < 1) {
    throw new Error('maxChars must be a positive integer');
  }

  for (const item of input.assignment) {
    if (item.mandatory) {
      throw new Error('assignment context cannot declare itself mandatory');
    }
  }

  const ordered = [...input.hierarchy, ...input.assignment]
    .map((item, ordinal) => ({ item, ordinal }))
    .sort((a, b) => a.item.layer - b.item.layer || a.ordinal - b.ordinal)
    .map(({ item }) => item);

  for (const item of ordered) validateItem(item);

  const byId = new Map<string, ContextItem>();
  const excluded: ExcludedContextItem[] = [];
  for (const item of ordered) {
    const prior = byId.get(item.id);
    if (prior) {
      if (prior.text !== item.text || prior.mandatory !== item.mandatory || prior.layer !== item.layer) {
        throw new Error(`conflicting definitions for context item ${item.id}`);
      }
      excluded.push({ item, reason: 'duplicate' });
      continue;
    }
    byId.set(item.id, item);
  }

  const unique = [...byId.values()];
  const mandatory = unique.filter((item) => item.mandatory);
  const optional = unique.filter((item) => !item.mandatory);
  const mandatoryText = render(mandatory);
  if (mandatoryText.length > input.maxChars) {
    throw new Error('mandatory context exceeds budget');
  }

  const included = [...mandatory];
  for (const item of optional) {
    const candidate = [...included, item];
    if (render(candidate).length <= input.maxChars) included.push(item);
    else excluded.push({ item, reason: 'budget' });
  }

  included.sort((a, b) => a.layer - b.layer || ordered.indexOf(a) - ordered.indexOf(b));
  return {
    text: render(included),
    included,
    excluded,
    totalChars: render(included).length,
    mandatoryPreserved: true,
  };
}
