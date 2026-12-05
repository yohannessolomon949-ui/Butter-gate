import type { AgentProfile } from '../types/scopegate.ts';

export function generateSdkConfig(agent: AgentProfile): string {
  const rulesBlock = agent.rules
    .map((rule) => {
      const constraintEntries: string[] = [];
      if (rule.constraints.maxAmountUsd !== undefined) {
        constraintEntries.push(`maxAmountUsd: ${rule.constraints.maxAmountUsd}`);
      }
      if (
        rule.constraints.allowedEmailDomains &&
        rule.constraints.allowedEmailDomains.length > 0
      ) {
        constraintEntries.push(
          `allowedEmailDomains: [${rule.constraints.allowedEmailDomains
            .map((d) => `'${d}'`)
            .join(', ')}]`
        );
      }
      if (rule.constraints.readOnlySql) {
        constraintEntries.push(`readOnlySql: true`);
      }
      if (
        rule.constraints.blockedEnvironments &&
        rule.constraints.blockedEnvironments.length > 0
      ) {
        constraintEntries.push(
          `blockedEnvironments: [${rule.constraints.blockedEnvironments
            .map((e) => `'${e}'`)
            .join(', ')}]`
        );
      }

      const constraintsLine =
        constraintEntries.length > 0
          ? `\n      constraints: { ${constraintEntries.join(', ')} },`
          : '';

      return `    ${rule.name}: {
      scope: '${rule.scope}',
      decision: '${rule.decision}',
      riskLevel: '${rule.riskLevel}',${constraintsLine}
    },`;
    })
    .join('\n');

  return `import { defineScopeGate } from '@scopegate/sdk';

export const ${toCamelCase(agent.slug)}Gate = defineScopeGate({
  agentId: '${agent.slug}',
  environment: '${agent.environment}',
  requireHumanApproval: ${Boolean(agent.requireHumanApprovalForAll)},
  budgets: {
    maxCallsPerRun: ${agent.maxCallsPerRun},
    maxUsdPerDay: ${agent.maxUsdPerDay},
  },
  tools: {
${rulesBlock}
  },
  onApprovalRequired: async (ctx) => {
    // Pause execution and notify human reviewer via Slack or Webhook
    return ctx.createApprovalTicket({
      tool: ctx.toolName,
      args: ctx.args,
      reason: ctx.reason,
    });
  },
});`;
}

export function generateMiddlewareSnippet(agent: AgentProfile): string {
  const varName = `${toCamelCase(agent.slug)}Gate`;
  return `import { GoogleGenAI } from '@google/genai';
import { ${varName} } from './scopegate.config';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function runGuardedAgent(prompt: string) {
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [${varName}.toGeminiTools()],
    },
  });

  for (const call of response.functionCalls ?? []) {
    const verdict = await ${varName}.authorize(call.name, call.args);

    if (verdict.decision === 'deny') {
      throw new Error(\`Blocked by ScopeGate: \${verdict.reason}\`);
    }

    if (verdict.decision === 'require_approval') {
      return { status: 'pending_approval', ticketId: verdict.ticketId, call };
    }

    // Safe to execute real tool handler
    await executeToolHandler(call.name, call.args);
  }

  return { status: 'completed', text: response.text };
}`;
}

function toCamelCase(slug: string): string {
  return slug.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
}
