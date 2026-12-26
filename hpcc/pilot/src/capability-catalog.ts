/**
 * Explicit capability surface for the isolated HPCC trading pilot.
 * This is not a universal registry; production adapters must supply a trusted,
 * versioned organization capability catalog and enforce it at invocation.
 */
const pilotReadOnlyCapabilities = new Set([
  'market-data.read',
  'market-data.history.read',
]);

export function isPilotReadOnlyCapability(capability: string): boolean {
  return pilotReadOnlyCapabilities.has(capability);
}
