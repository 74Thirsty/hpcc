export function simpleMovingAverage(values: readonly number[], period: number): Array<number | null> {
  if (!Number.isInteger(period) || period < 1) throw new Error('SMA period must be a positive integer');
  return values.map((_, index) => {
    if (index + 1 < period) return null;
    const window = values.slice(index + 1 - period, index + 1);
    if (window.some((value) => !Number.isFinite(value))) return null;
    return window.reduce((sum, value) => sum + value, 0) / period;
  });
}

export interface IndicatorBar {
  high: number;
  low: number;
  close: number;
}

/** Simple average true range over the latest period of prior-close ranges. */
export function averageTrueRange(bars: readonly IndicatorBar[], period = 14): number | null {
  if (!Number.isInteger(period) || period < 1) throw new Error('ATR period must be a positive integer');
  if (bars.length <= period) return null;
  const ranges: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const current = bars[index];
    const previousClose = bars[index - 1].close;
    ranges.push(Math.max(
      current.high - current.low,
      Math.abs(current.high - previousClose),
      Math.abs(current.low - previousClose),
    ));
  }
  const recent = ranges.slice(-period);
  if (recent.length !== period || recent.some((range) => !Number.isFinite(range) || range < 0)) return null;
  return recent.reduce((sum, range) => sum + range, 0) / period;
}
