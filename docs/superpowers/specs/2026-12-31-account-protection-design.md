# MCP Account Protection & Profit Capture — Design

Date: 2026-12-31
Owner authorization: MCP account `••••0826` is the owner's account; the agent is explicitly allowed to place orders on it.

## Intent

Protect capital and capture profits across the MCP account's equity holdings, extending the IONQ ratcheting stop to a unified monitor with a partial take-profit step.

## Current state (at design time)

- ANT: 0.06 shares @ $152.17 avg, $145.60 last (-$0.39 / -4.3%); post-buy peak $161.87 (12/24); static alerts at $125 and $112.5.
- IONQ: 0.24 shares @ $34.17 avg, $33.23 last (-$0.23 / -2.8%); peak $34.51; active 8% ratchet stop $31.75 (automation `aut_2cc8ad8ee001iI4LfaD43jT34q`).
- META: 0.006 shares @ $726.67 avg, $699.64 last (-$0.16 / -3.7%); peak $728.45 (12/29); no alert.
- Equity value ~$20.91, cash $0.03, crypto dust $0.16 (16 PNUT, 0.00000033 ETH), total ~$21.10; buying power $0.03.
- All positions fractional; no open orders; no options.

## Constraints

- Fractional shares cannot use Robinhood `stop_market`, `stop_limit`, or OCO orders (whole shares required). Exits and scale-outs must be regular-hours market orders (`gfd`, `regular_hours`); fractional orders must be worth at least $1 unless closing the entire position.
- Buying power $0.03: no new buys, no averaging down, no scale-ins. Profit capture can only come from exits on existing holdings.
- Default account `••••8181` is not accessible to this agent and is out of scope.
- Crypto dust (~$0.16) is out of scope.
- Alerts are informational only; the monitor's orders provide the protection.

## Approaches considered

1. **Unified multi-symbol ratchet + partial take-profit (chosen).** One automation monitors all held equities: upward-only ratcheting stop per symbol, synced `price_below` alerts, full fractional market sell on stop breach, and a one-time partial scale-out at a gain target. Chosen by owner.
2. **Ratcheting stops only.** Simpler, but no gain is realized until the full exit.
3. **Uniform 8% trail on all symbols.** Rejected by owner: 8% is too loose for META's 2–4% daily range; volatility-matched trails chosen (ANT 8%, IONQ 8%, META 5%).
4. **Native stop / OCO orders.** Ruled out by fractional-share constraint.

## Decisions (owner + builder calls)

- **ANT:** honor the 8% ratchet from its true $161.87 peak → stop $148.92 > $145.60, so sell all 0.06 ANT immediately at market to protect capital; disable/remove its two stale alerts.
- **Trails:** IONQ 8%, ANT 8% (moot after exit), META 5%.
- **Partial take-profit (builder call):** once price reaches **+10% above the position's current average buy price** and no scale-out has happened yet, sell **1/3 of sellable shares** (rounded down to 3 decimals; skipped if the slice is worth less than $1), then continue ratcheting the remainder. One scale-out per position.
  - IONQ: +10% = $37.59 → sell ~0.08 shares, keep ~0.16.
  - META: +10% = $799.34 → sell ~0.002 shares, keep ~0.004.
- **Priority:** stop-breach full exit takes precedence over take-profit if both conditions are true on the same check.
- **Cadence:** every 2 minutes, `America/New_York`, regular session only (`get_market_hours` `regular.open_now`).
- **Idempotency:** check open sell orders per symbol before submitting; stable `ref_id` per logical order.
- **Alert sync:** existing IONQ alert `52968159-7d87-4539-b2e2-001c435e442f` and a new META `price_below` alert stay synced to each ratcheted stop.

## Risks / non-goals

- Poll-interval and gap slippage: a fast drop between checks or at the open can fill below the stop.
- Regular-hours only; extended-hours moves are not protected.
- No new entries, no options, no crypto trading, no tax-lot selection, no shorting.
- This executes the owner's rules, not a recommendation on any security.
