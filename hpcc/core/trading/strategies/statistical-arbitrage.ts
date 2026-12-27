export interface StatisticalArbitrageInput {
  instrument: string;
  timeframe: string;
  basket?: readonly { instrument: string }[];
}

type StatisticalArbitrageDecline = {
  status: 'NO_SIGNAL';
  strategyId: 'quant_statistical_arbitrage';
  reason: 'missing_basket' | 'stat_arb_basket_model_not_calibrated';
  instrument: string;
  timeframe: string;
  requiredData: readonly string[];
  evidence: Readonly<Record<string, string | number>>;
};

/** Mirrors only executable STRATEGY-045 behavior; it never emits a trading signal. */
export function detectStatisticalArbitrage(input: StatisticalArbitrageInput): StatisticalArbitrageDecline {
  if (!input || !input.instrument?.trim() || !input.timeframe?.trim()) throw new Error('invalid strategy input');
  if (!Array.isArray(input.basket) || input.basket.length < 2) {
    return {
      status: 'NO_SIGNAL', strategyId: 'quant_statistical_arbitrage', reason: 'missing_basket',
      instrument: input.instrument, timeframe: input.timeframe, requiredData: ['multi_asset_basket'],
      evidence: { note: 'Provide ctx.basket with correlated asset returns/prices' },
    };
  }
  return {
    status: 'NO_SIGNAL', strategyId: 'quant_statistical_arbitrage',
    reason: 'stat_arb_basket_model_not_calibrated', instrument: input.instrument, timeframe: input.timeframe,
    requiredData: ['calibrated_basket_model'], evidence: { basketSize: input.basket.length },
  };
}
