/**
 * Interface-only ASSE service port owned by HPCC.
 *
 * Concrete trading classes are deliberately absent from this file. An ASSE
 * adapter supplies compatible constructors and functions during composition.
 */
export interface AsseRuntimeServices {
  readonly SurveillanceEngine: new (options: any) => any;
  readonly ContractDerivedFeatureGraph: new (...args: any[]) => any;
  readonly PositionOutcomeTracker: new (options: any) => any;
  readonly VerifiedFeeScheduleRegistry: new (schedules: any) => any;
  readonly AccountLedger: new (options: any) => any;
  readonly OrderLifecycle: new (options: any) => any;
  readonly StrategyAlertLifecycle: new (options: any) => any;
  readonly TemporalSequenceEngine: new (options: any) => any;
  readonly SurveillanceCadencePlanner: new (options: any) => any;
  readonly resolveVerifiedExecutionCosts: (request: any) => any;
  readonly validateSurveillanceEvent: (event: any) => void;
  readonly detectMarketRegime: (bars: any, options?: any) => any;
  readonly selectOpportunities: (candidates: any, limits: any) => any;
  readonly qualifyStrategyAlert: (input: any) => any;
}
