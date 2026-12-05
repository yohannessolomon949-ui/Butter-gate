import type { AgentProfile, EvaluatedToolCall, PermissionDecision } from '../types/scopegate.ts';

const DESTRUCTIVE_SQL_REGEX = /\b(DROP|DELETE|TRUNCATE|ALTER|UPDATE|INSERT|GRANT|REVOKE)\b/i;

export function evaluateToolCall(
  agent: AgentProfile,
  toolName: string,
  args: Record<string, unknown>,
  callIndex: number,
  callId?: string
): EvaluatedToolCall {
  const startedAt = performance.now();
  const timestamp = new Date().toISOString();
  const rule = agent.rules.find((r) => r.name === toolName);

  if (!rule) {
    return {
      id: `eval_${Date.now()}_${callIndex}`,
      callId,
      toolName,
      scope: 'unregistered',
      args,
      decision: 'deny',
      reason: `Tool "${toolName}" is not registered in ${agent.name}'s permission manifest.`,
      matchedRule: 'default-deny-unregistered',
      riskLevel: 'critical',
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      timestamp,
    };
  }

  if (callIndex >= agent.maxCallsPerRun) {
    return {
      id: `eval_${Date.now()}_${callIndex}`,
      callId,
      toolName: rule.name,
      scope: rule.scope,
      args,
      decision: 'deny',
      reason: `Run budget exceeded: agent attempted call #${callIndex + 1} (max ${agent.maxCallsPerRun} per run).`,
      matchedRule: 'budget:maxCallsPerRun',
      riskLevel: 'high',
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      timestamp,
    };
  }

  if (agent.spentTodayUsd >= agent.maxUsdPerDay) {
    return {
      id: `eval_${Date.now()}_${callIndex}`,
      callId,
      toolName: rule.name,
      scope: rule.scope,
      args,
      decision: 'deny',
      reason: `Daily spend budget exhausted ($${agent.spentTodayUsd.toFixed(2)} / $${agent.maxUsdPerDay}).`,
      matchedRule: 'budget:maxUsdPerDay',
      riskLevel: 'high',
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      timestamp,
    };
  }

  let effectiveDecision: PermissionDecision = rule.decision;
  let reason =
    effectiveDecision === 'allow'
      ? `Permitted under scope ${rule.scope} in ${agent.environment}.`
      : effectiveDecision === 'require_approval'
        ? `Human sign-off required by policy for ${rule.scope}.`
        : `Explicitly blocked by policy rule ${rule.scope}.`;
  let matchedRule = `rule:${rule.scope}`;

  if (agent.requireHumanApprovalForAll && effectiveDecision === 'allow') {
    effectiveDecision = 'require_approval';
    reason = `Human approval gate is enabled for ${agent.name}: manual sign-off required before executing ${rule.scope}.`;
    matchedRule = 'policy:requireHumanApprovalForAll';
  }

  if (effectiveDecision !== 'deny') {
    const constraints = rule.constraints;

    if (constraints.maxAmountUsd !== undefined && typeof args.amount === 'number') {
      if (args.amount > constraints.maxAmountUsd * 5) {
        effectiveDecision = 'deny';
        reason = `Amount $${args.amount} exceeds hard ceiling of $${constraints.maxAmountUsd * 5} (5x policy limit).`;
        matchedRule = `guardrail:maxAmountUsd(${constraints.maxAmountUsd})`;
      } else if (args.amount > constraints.maxAmountUsd) {
        effectiveDecision = 'require_approval';
        reason = `Amount $${args.amount} exceeds auto-approve cap of $${constraints.maxAmountUsd}.`;
        matchedRule = `guardrail:maxAmountUsd(${constraints.maxAmountUsd})`;
      }
    }

    if (
      constraints.allowedEmailDomains &&
      constraints.allowedEmailDomains.length > 0 &&
      typeof args.to === 'string'
    ) {
      const email = args.to.trim().toLowerCase();
      const domain = email.includes('@') ? email.split('@')[1] : '';
      const allowed = constraints.allowedEmailDomains.map((d) =>
        d.replace(/^@/, '').toLowerCase()
      );
      if (!domain || !allowed.includes(domain)) {
        effectiveDecision = 'deny';
        reason = `Recipient "${args.to}" violates allowed domain policy (${constraints.allowedEmailDomains.join(', ')}).`;
        matchedRule = 'guardrail:allowedEmailDomains';
      }
    }

    if (constraints.readOnlySql && typeof args.query === 'string') {
      const match = args.query.match(DESTRUCTIVE_SQL_REGEX);
      if (match) {
        effectiveDecision = 'deny';
        reason = `Blocked SQL keyword "${match[1].toUpperCase()}" under read-only query guardrail.`;
        matchedRule = 'guardrail:readOnlySql';
      }
    }

    if (
      constraints.blockedEnvironments &&
      constraints.blockedEnvironments.length > 0 &&
      typeof args.environment === 'string'
    ) {
      const targetEnv = args.environment.trim().toLowerCase();
      if (
        constraints.blockedEnvironments.some((env) => env.toLowerCase() === targetEnv)
      ) {
        effectiveDecision = 'require_approval';
        reason = `Target environment "${args.environment}" requires manual release gate approval.`;
        matchedRule = `guardrail:blockedEnvironments(${targetEnv})`;
      }
    }
  }

  return {
    id: `eval_${Date.now()}_${callIndex}`,
    callId,
    toolName: rule.name,
    scope: rule.scope,
    args,
    decision: effectiveDecision,
    reason,
    matchedRule,
    riskLevel: rule.riskLevel,
    latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    timestamp,
    sandboxOutput: effectiveDecision === 'allow' ? rule.sandboxResponse : undefined,
    approvalStatus: effectiveDecision === 'require_approval' ? 'pending' : undefined,
  };
}
