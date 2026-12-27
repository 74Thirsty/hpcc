import type { WorkflowDefinition, WorkflowStep } from './state.ts';
import { validateWorkflowDefinition } from './state.ts';
import type { SopDefinition, SopRegistry } from './sop.ts';
import { CANONICAL_SOP_ACTIONS, createCanonicalSopRegistry, validateSopWorkflowLinks } from './sop.ts';

const OWNER_PRIORITY = 1000;
const PROTECTIVE_PRIORITY = 800;
const MONITORING_PRIORITY = 700;
const TRADING_PRIORITY = 500;
const SURVEILLANCE_PRIORITY = 100;
const MAINTENANCE_PRIORITY = 10;

const PRIORITIES: Record<string, number> = {
  'owner.command.purchase': OWNER_PRIORITY,
  'owner.command.sale': OWNER_PRIORITY,
  'position.exit': PROTECTIVE_PRIORITY,
  'order.cancel': PROTECTIVE_PRIORITY,
  'order.monitor': MONITORING_PRIORITY,
  'position.monitor': MONITORING_PRIORITY,
  'order.submit': TRADING_PRIORITY,
  'order.prepare': TRADING_PRIORITY,
  'risk.evaluate': TRADING_PRIORITY,
  'opportunity.qualify': TRADING_PRIORITY,
  'portfolio.evaluate': TRADING_PRIORITY,
  'outcome.record': TRADING_PRIORITY,
  'reconciliation.run': 300,
  'assignment.execute': 200,
  'context.compile': 200,
  'market.surveillance.scan': SURVEILLANCE_PRIORITY,
  'account.discover': 50,
  'workflow.recover': 400,
  'diagnostics.collect': MAINTENANCE_PRIORITY,
};

function stepsFromSop(sop: SopDefinition): WorkflowStep[] {
  return sop.executionWorkflow.map((stepId) => ({
    id: stepId,
    handler: `${sop.action}:${stepId}`,
  }));
}

export function buildCanonicalWorkflows(sops: readonly SopDefinition[]): WorkflowDefinition[] {
  return sops.map((sop) => {
    const priority = PRIORITIES[sop.action] ?? 100;
    const definition: WorkflowDefinition = {
      id: sop.workflowId,
      version: sop.version,
      name: sop.title,
      sopId: sop.id,
      priority,
      capability: sop.requiredCapabilities[0],
      steps: stepsFromSop(sop),
    };
    validateWorkflowDefinition(definition);
    return definition;
  });
}

export class WorkflowRegistry {
  private readonly byId = new Map<string, WorkflowDefinition>();

  constructor(definitions: readonly WorkflowDefinition[]) {
    if (!Array.isArray(definitions)) throw new Error('workflow definitions must be an array');
    for (const definition of definitions) {
      validateWorkflowDefinition(definition);
      if (this.byId.has(definition.id)) throw new Error(`duplicate workflow id: ${definition.id}`);
      this.byId.set(definition.id, structuredClone(definition));
    }
  }

  get(id: string): WorkflowDefinition | null {
    const workflow = this.byId.get(id);
    return workflow ? structuredClone(workflow) : null;
  }

  getOrThrow(id: string): WorkflowDefinition {
    const workflow = this.get(id);
    if (!workflow) throw new Error(`unknown workflow: ${id}`);
    return workflow;
  }

  list(): WorkflowDefinition[] {
    return [...this.byId.values()].sort((left, right) => left.id.localeCompare(right.id)).map((workflow) => structuredClone(workflow));
  }
}

export interface CanonicalWorkflowSystem {
  sops: SopRegistry;
  workflows: WorkflowRegistry;
}

export function createCanonicalWorkflowSystem(): CanonicalWorkflowSystem {
  const sops = createCanonicalSopRegistry();
  const workflows = new WorkflowRegistry(buildCanonicalWorkflows(sops.list()));
  validateSopWorkflowLinks(sops, workflows.list());
  return { sops, workflows };
}

export const CANONICAL_WORKFLOW_ACTIONS: readonly string[] = CANONICAL_SOP_ACTIONS;
