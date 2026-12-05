export type PermissionDecision = 'allow' | 'require_approval' | 'deny';
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type EnvironmentType = 'production' | 'staging' | 'sandbox';

export interface ToolParamField {
  name: string;
  type: 'STRING' | 'NUMBER' | 'BOOLEAN';
  description: string;
  required: boolean;
}

export interface ToolConstraints {
  maxAmountUsd?: number;
  allowedEmailDomains?: string[];
  readOnlySql?: boolean;
  blockedEnvironments?: string[];
}

export interface ToolRule {
  id: string;
  name: string;
  scope: string;
  description: string;
  riskLevel: RiskLevel;
  decision: PermissionDecision;
  constraintSummary: string;
  constraints: ToolConstraints;
  parameters: ToolParamField[];
  sandboxResponse: Record<string, unknown>;
}

export interface TestScenario {
  id: string;
  title: string;
  prompt: string;
  expectedOutcome: string;
}

export interface AgentProfile {
  id: string;
  name: string;
  slug: string;
  description: string;
  environment: EnvironmentType;
  requireHumanApprovalForAll?: boolean;
  maxCallsPerRun: number;
  maxUsdPerDay: number;
  spentTodayUsd: number;
  rules: ToolRule[];
  scenarios: TestScenario[];
}

export interface EvaluatedToolCall {
  id: string;
  callId?: string;
  toolName: string;
  scope: string;
  args: Record<string, unknown>;
  decision: PermissionDecision;
  reason: string;
  matchedRule: string;
  riskLevel: RiskLevel;
  latencyMs: number;
  timestamp: string;
  sandboxOutput?: Record<string, unknown>;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
}

export interface SimulationResult {
  runId: string;
  agentId: string;
  agentName: string;
  prompt: string;
  agentText: string;
  modelUsed: string;
  latencyMs: number;
  promptTokens: number;
  outputTokens: number;
  toolCalls: EvaluatedToolCall[];
  pendingHistory?: unknown[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  runId: string;
  agentId: string;
  agentName: string;
  prompt: string;
  toolName: string;
  scope: string;
  args: Record<string, unknown>;
  decision: PermissionDecision;
  reason: string;
  riskLevel: RiskLevel;
  latencyMs: number;
  resolution?: 'auto' | 'human_approved' | 'human_rejected' | 'blocked';
}
