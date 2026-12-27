/** Authorization decision reference passed by HPCC to an external adapter. */
export interface AdapterAuthorization {
  decisionId: string;
  capability: string;
  allowed: boolean;
}
