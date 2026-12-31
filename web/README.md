# HPCC Web Command Center

Zero-dependency Node HTTP command center for the canonical `HpccRuntime`.

## Wiring

```ts
import { createWebCommandCenterServer } from './command-center.ts';

const { server, center } = createWebCommandCenterServer({
  runtime, // canonical createHpccRuntime instance
  authenticate({ authorization }) {
    // Verify the bearer token through the authorized identity boundary.
    // Return { tenantId, ownerPositionId, jurisdiction? } or null.
  },
});
```

The server exposes:

- `GET /` and `GET /control`: static dashboard/control shell (no runtime state embedded)
- `GET /api/state`: authenticated JSON snapshot from live runtime calls
- `POST /api/owner-command`: authenticated owner PURCHASE/SALE routed through
  `runtime.processOwnerCommand`
- `POST /api/intervene`: authenticated PAUSE/RESUME/CANCEL/RECOVER routed
  through `runtime.ownerIntervene`

Bearer tokens are read only from the `Authorization` header. Identity fields
(`credential`, `actorPositionId`, `tenantId`, `ownerPositionId`,
`positionId`) are rejected if supplied in JSON bodies. State snapshots omit
workflow inputs and context blocks so owner credentials and internal auth
digests are never serialized to the browser.

This is a local/non-production interface. It does not enable live trading,
brokerage connectivity, or deployment by itself.
