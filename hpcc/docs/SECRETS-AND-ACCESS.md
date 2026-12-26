# HPCC secrets and action authorization — implementation contract

Status: pilot contracts implemented; production access path NOT READY.

## Evidence from the existing Stratagem Trader

Read-only inspection of `/root/home/Apps/stratagem-trader` found these useful patterns:

- `agent/sops/registry.json` makes SOP status explicit (`APPROVED`, `DRAFT`, `SUPERSEDED`, `REVOKED`, `AWAITING_APPROVAL`), defines exact action classes/tools and lists prerequisites.
- `agent/scripts/sop_authorization.mjs` denies missing/unapproved SOPs, scope mismatch, and absent prerequisites, and appends decision records.
- `agent/scripts/mcp_call.mjs` invokes SOP authorization before MCP dispatch.
- `agent/scripts/mcp_gateway.mjs` applies default-deny tool policy and, for state-changing brokerage, checks a scoped single-use authorization, designated account, risk governance, and a risk lock before consuming authorization.
- `agent/scripts/strategy/execution_bridge.mjs` uses the existing gateway/authorization/lifecycle path rather than creating a parallel order transport.

Important adaptation rather than blind copying: the Trader SOP helper treats `action.prerequisites_satisfied` as caller assertions. HPCC's pilot instead calls an injected prerequisite verifier with the authenticated principal and action. The registry, identity, prerequisite, and audit adapters remain trusted infrastructure boundaries to implement and independently verify; TypeScript interfaces and fake-port tests do not establish their real-world trustworthiness. HPCC does not import the Trader's registry or confer its permissions.

No `.sops.yaml` or SOPS executable was found in the inspected project scope. No age recipient or secret set was surfaced by the inspected project files; no key or credential was accessed. Therefore there is no established recipient or encrypted secret set to reuse or validate here. The SOPS CLI invocation below follows the official reference and identity documentation: https://getsops.io/docs/reference/ and https://getsops.io/docs/usage/identities/.

## Pilot implementation

- `pilot/src/sop-gate.ts` is provider-neutral. It checks authenticated identity equality, a verified registry snapshot/revision, exact APPROVED status, validity interval, exact action-class AND tool scope, and externally checked prerequisites. Every decision is passed to an audit port; audit failure changes the result to deny. There is no wildcard/allow-all scope.
- `pilot/src/secret-access.ts` resolves a secret only through an injected catalog, requires authenticated consumer identity and policy approval before decryption, returns only one named key-path string, and collapses errors to `null` so provider stderr/plaintext is not returned. It includes a SOPS JSON CLI adapter that does not invoke a shell, uses bounded output/time, filters the child environment to PATH/HOME plus `SOPS_AGE_KEY_FILE`, and returns a generic error. It does not accept `SOPS_AGE_KEY` inline.
- The secret is necessarily present briefly in the caller's process memory when returned. Callers must not log, serialize, persist, or put it in model context. A dedicated short-lived secret-injection mechanism would be safer for many deployments.
- Unit tests use fake ports and fixture strings. They verify contract behavior, not actual SOPS decryption, age identity, file recipients, provider credentials, or deployment isolation.

## Required deployment wiring (not performed)

1. Owner/security administrator supplies and verifies an age recipient for encryption and distinct, least-privilege decryption identities for local/cloud runtime. Do not infer recipients from private keys or add placeholders as if valid.
2. Define the tracked `.sops.yaml` creation rules only after recipients and encrypted-file locations are approved. Preserve existing encrypted metadata; do not decrypt/replace/re-encrypt unknown files.
3. Provision the private age identity out-of-repository through the approved secret mechanism; ensure `SOPS_AGE_KEY_FILE` points only to a protected identity file. Verify file ownership/mode and access by the exact runtime identity without printing key material.
4. Store only encrypted application secret documents in the repository; verify SOPS metadata/recipients statically. Never use plaintext `.env`, hardcoded values, command-line secret values, or secret-bearing logs.
5. Implement the `SecretAccessPorts` catalog, policy, and identity adapters with organization/position/consumer isolation, a reviewed secret-name allowlist, version/revocation handling, and non-decrypting audit metadata. Test cross-tenant and wrong-consumer denial.
6. Verify SOPS CLI version and age decryption under each authorized runtime identity, then prove unauthorized identities fail. Record only pass/fail and identity labels, never secret values or key content.
7. Implement persistent verified SOP registry and audit ports, with tamper-evident source/version approval, identity-backed prerequisite checks, revocation/expiry behavior, and durable audit-before-allow. Wire every action dispatch path through this gate and the separate HPCC capability gateway.
8. Verify the separation: SOP authorization is procedural permission only; it never grants a capability. Capability policy, risk gate, one-time execution authorization, and broker adapter checks remain independent gates.

## Verification and recovery

The relevant contracts have unit tests in `pilot/tests/sop-gate.test.ts` and `pilot/tests/secret-access.test.ts`; run `npm test` from `pilot/`. SOPS CLI integration is explicitly unverified because the executable and recipient/identity setup are absent. No production secret access is authorized by this document.

All implementation additions are isolated in the pilot. To recover, remove/restore only those new pilot files and this document after preserving the working tree; do not reset or clean the repository because it contains unrelated untracked artifacts. No external state changed, so no external rollback is required.
