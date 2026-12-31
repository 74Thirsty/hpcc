export type RobinhoodPositionSnapshot = {
  symbol: string;
  quantity: number;
  marketValueUsd: number;
};

export type RobinhoodRawSnapshot = {
  accountId: string;
  observedAt: number;
  equityUsd: number;
  buyingPowerUsd: number;
  positions: RobinhoodPositionSnapshot[];
};

export type RobinhoodSnapshot = {
  accountBindingId: string;
  observedAt: number;
  equityUsd: number;
  buyingPowerUsd: number;
  positions: RobinhoodPositionSnapshot[];
  stale: false;
};

export type RobinhoodReadPort = {
  getSnapshot(): Promise<RobinhoodSnapshot>;
};

export type RobinhoodReadClient = {
  getSnapshot(): Promise<RobinhoodRawSnapshot>;
};

export type RobinhoodAdapterOptions = {
  now: () => number;
  maxAgeMs: number;
  expectedAccountId: string;
  accountBindingId: string;
};

/** Read-only Robinhood boundary. It deliberately exposes no order methods. */
export function createRobinhoodReadAdapter(
  client: RobinhoodReadClient,
  options: RobinhoodAdapterOptions,
): RobinhoodReadPort {
  if (!Number.isFinite(options.maxAgeMs) || options.maxAgeMs < 0 ||
      !options.expectedAccountId?.trim() || !options.accountBindingId?.trim()) {
    throw new Error('Robinhood adapter requires a valid freshness limit and explicit account binding');
  }
  return {
    async getSnapshot() {
      const snapshot = await client.getSnapshot();
      const now = options.now();
      if (!Number.isFinite(now) || !Number.isFinite(snapshot.observedAt) || snapshot.observedAt > now) {
        throw new Error('invalid observation time');
      }
      if (typeof snapshot.accountId !== 'string' || snapshot.accountId !== options.expectedAccountId) {
        throw new Error('Robinhood account binding mismatch');
      }
      const validNumber = (value: number) => Number.isFinite(value) && value >= 0;
      if (
        !snapshot.accountId.trim() ||
        !validNumber(snapshot.equityUsd) ||
        !validNumber(snapshot.buyingPowerUsd) ||
        !Array.isArray(snapshot.positions) ||
        snapshot.positions.some((position) =>
          !position || typeof position !== 'object' ||
          typeof position.symbol !== 'string' || !position.symbol.trim() ||
          !validNumber(position.quantity) || !validNumber(position.marketValueUsd),
        )
      ) {
        throw new Error('invalid account snapshot');
      }
      if (now - snapshot.observedAt > options.maxAgeMs) throw new Error('stale Robinhood snapshot');
      return {
        accountBindingId: options.accountBindingId,
        observedAt: snapshot.observedAt,
        equityUsd: snapshot.equityUsd,
        buyingPowerUsd: snapshot.buyingPowerUsd,
        positions: snapshot.positions.map((position) => ({ ...position })),
        stale: false as const,
      };
    },
  };
}
