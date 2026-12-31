/**
 * Explicit application-composition registry.
 *
 * HPCC owns registration mechanics only. Domain implementations are supplied
 * by an adapter at composition time and are never imported by the registry.
 */
export interface RegisteredDomain {
  readonly domainId: string;
  readonly capabilities?: readonly string[];
}

export class DomainRegistry<T extends RegisteredDomain = RegisteredDomain> {
  private readonly domains = new Map<string, T>();

  register(domain: T): void {
    if (!domain || typeof domain.domainId !== 'string' || domain.domainId.trim() === '') {
      throw new Error('domain registration requires a non-empty domainId');
    }
    if (this.domains.has(domain.domainId)) {
      throw new Error(`domain is already registered: ${domain.domainId}`);
    }
    this.domains.set(domain.domainId, domain);
  }

  get(domainId: string): T | null {
    return this.domains.get(domainId) ?? null;
  }

  has(domainId: string): boolean {
    return this.domains.has(domainId);
  }

  list(): readonly T[] {
    return [...this.domains.values()];
  }
}
