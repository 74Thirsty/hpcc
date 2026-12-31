# IONQ Ratcheting Stop-Loss — Design

Date: 2026-12-31
Owner authorization: MCP account `••••0826` is the owner's account; the agent is explicitly allowed to place orders on it.

## Intent

Protect and maximize profit on the open IONQ position with a stop that only moves upward as price makes new highs, then exit the full position at market if price falls to the ratcheted stop.

## Current state

- Account `••••0826` (only agentic-accessible account): 0.24 IONQ shares, average cost $34.17, last quote $33.89 at 09:37 ET (unrealized ≈ -$0.07 / -0.8%).
- Fills: 0.08 @ $34.055 and 0.09 @ $34.158 (12/30), 0.07 @ $34.455 (12/31).
- No open equity/option/advanced orders; no option positions. One stale `price_below $34.41` alert (`52968159-7d87-4539-b2e2-001c435e442f`).
- Peak since entry: $34.51. Recent daily ranges: 5–10%.

## Constraints

- 0.24 shares is fractional: Robinhood `stop_market`, `stop_limit`, and OCO advanced orders require whole shares. Fractional sells are regular-hours market orders only (`gfd`, `regular_hours`).
- Therefore no exchange-side trailing stop can be used. The stop must be monitored and the exit submitted as a fractional market sell.
- The default account `••••8181` is not accessible to this agent and is out of scope.
- Alerts are informational only; they do not execute trades.

## Approaches considered

1. **Scheduled monitor: auto-ratchet + auto-sell (chosen).** A recurring code automation checks the quote during the regular session, ratchets the stop upward on new highs, keeps a `price_below` alert synced to the stop, and submits a fractional market sell for all sellable shares if the stop is breached. Trades tick-level precision for reliable execution on fractional shares; carries poll-interval and gap risk.
2. **Ratcheting alert, manual sell.** Same stop logic, but no autonomous order; owner must act on the notification. Rejected: owner asked for automated position management.
3. **Native stop / OCO order.** Ruled out by the whole-share constraint.
4. **Static stop alert.** Rejected: does not ratchet or lock in gains.

## Rules

- Trail width: **8%** below the running peak.
- Initial peak: $34.51 (observed high since entry); initial stop: `34.51 × 0.92 = 31.7492` → **$31.75**.
- `peak = max(peak, current_price)`; `stop = max(stop, peak × 0.92)`. Stop never decreases.
- Because the trail is a percentage of the running peak, once the peak exceeds `$34.17 / 0.92 ≈ $37.14`, the stop naturally reaches breakeven and above.
- Monitor cadence: every 2 minutes, `America/New_York`, only during the `regular` session reported by `get_market_hours`.
- Guard against duplicate exits: check open IONQ orders and use a stable `ref_id` on the sell.
- On breach: sell `shares_available_for_sells` (all 0.24 shares) with `type=market`, `time_in_force=gfd`, `market_hours=regular_hours`; mark automation done and report the outcome.
- On no position left: mark done and stop.
- On ratchet step-up: update the existing `price_below` alert to the new stop; no duplicate alerts.
- Alert notifications are informational; actual protection comes from the monitor's sell.

## Risks / non-goals

- Poll-interval and overnight/gap slippage: a fast drop between checks or at the open can fill below the stop.
- No add-on/scale-in logic, no options, no short positions, no other symbols.
- Not a recommendation on IONQ; strictly execution of the owner's stop rule.
