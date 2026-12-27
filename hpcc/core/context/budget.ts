export interface ContextTokenAccounting {
  mandatoryTokens: number;
  optionalTokens: number;
  totalTokens: number;
  budget: number;
  remaining: number;
  utilization: number;
}

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function safeTokenCount(text: string, countTokens: (value: string) => number): number {
  if (typeof countTokens !== 'function') throw new Error('token counter is required');
  const count = countTokens(text);
  if (!Number.isInteger(count) || count < 0) throw new Error('token counter returned an invalid count');
  return count;
}

export function accountTokens(input: {
  mandatoryTokens: number;
  optionalTokens: number;
  budget: number;
}): ContextTokenAccounting {
  const { mandatoryTokens, optionalTokens, budget } = input;
  if (![mandatoryTokens, optionalTokens, budget].every((value) => Number.isInteger(value) && value >= 0) || budget < 1) {
    throw new Error('invalid token accounting inputs');
  }
  const totalTokens = mandatoryTokens + optionalTokens;
  if (totalTokens > budget) throw new Error('context token budget exceeded');
  return {
    mandatoryTokens,
    optionalTokens,
    totalTokens,
    budget,
    remaining: budget - totalTokens,
    utilization: Math.round((totalTokens / budget) * 10000) / 10000,
  };
}

export interface TokenBudgetLedgerEntry { id: string; tokens: number; reason: string; accepted: boolean }

export class TokenBudgetLedger {
  private readonly budget: number;
  private readonly entries: TokenBudgetLedgerEntry[] = [];

  constructor(budget: number) {
    if (!Number.isInteger(budget) || budget < 1) throw new Error('token budget must be a positive integer');
    this.budget = budget;
  }

  get used(): number {
    return this.entries.filter((entry) => entry.accepted).reduce((sum, entry) => sum + entry.tokens, 0);
  }

  get remaining(): number {
    return this.budget - this.used;
  }

  reserve(id: string, tokens: number, reason: string): boolean {
    if (!nonEmpty(id) || !nonEmpty(reason)) throw new Error('budget ledger entry requires id and reason');
    if (!Number.isInteger(tokens) || tokens < 0) throw new Error('budget ledger token count is invalid');
    const accepted = tokens <= this.remaining;
    this.entries.push({ id, tokens, reason, accepted });
    return accepted;
  }

  snapshot(): { budget: number; used: number; remaining: number; entries: TokenBudgetLedgerEntry[] } {
    return { budget: this.budget, used: this.used, remaining: this.remaining, entries: this.entries.map((entry) => ({ ...entry })) };
  }
}
