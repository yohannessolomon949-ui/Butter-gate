import { useState } from 'react';
import { Plus, ShieldAlert, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import type {
  AgentProfile,
  EnvironmentType,
  PermissionDecision,
  RiskLevel,
  ToolRule,
} from '../types/scopegate.ts';

interface PoliciesViewProps {
  agent: AgentProfile;
  onUpdateAgent: (updated: AgentProfile) => void;
  onOpenSandbox: () => void;
}

const DECISION_OPTIONS: { value: PermissionDecision; label: string }[] = [
  { value: 'allow', label: 'Allow' },
  { value: 'require_approval', label: 'Approval' },
  { value: 'deny', label: 'Deny' },
];

export function PoliciesView({ agent, onUpdateAgent, onOpenSandbox }: PoliciesViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [toolName, setToolName] = useState('');
  const [scope, setScope] = useState('');
  const [description, setDescription] = useState('');
  const [riskLevel, setRiskLevel] = useState<RiskLevel>('medium');
  const [decision, setDecision] = useState<PermissionDecision>('require_approval');
  const [paramName, setParamName] = useState('target');
  const [paramType, setParamType] = useState<'STRING' | 'NUMBER' | 'BOOLEAN'>('STRING');
  const [maxAmountUsd, setMaxAmountUsd] = useState('');
  const [readOnlySql, setReadOnlySql] = useState(false);

  const handleDecisionChange = (ruleId: string, nextDecision: PermissionDecision) => {
    const nextRules = agent.rules.map((r) =>
      r.id === ruleId ? { ...r, decision: nextDecision } : r
    );
    onUpdateAgent({ ...agent, rules: nextRules });
  };

  const handleDeleteRule = (ruleId: string) => {
    onUpdateAgent({
      ...agent,
      rules: agent.rules.filter((r) => r.id !== ruleId),
    });
  };

  const handleEnvironmentChange = (environment: EnvironmentType) => {
    onUpdateAgent({ ...agent, environment });
  };

  const handleMaxCallsChange = (value: number) => {
    if (Number.isNaN(value) || value < 1 || value > 50) return;
    onUpdateAgent({ ...agent, maxCallsPerRun: value });
  };

  const handleMaxSpendChange = (value: number) => {
    if (Number.isNaN(value) || value < 1 || value > 100000) return;
    onUpdateAgent({ ...agent, maxUsdPerDay: value });
  };

  const handleAddTool = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = toolName.trim().replace(/\s+/g, '_').toLowerCase();
    const cleanScope = scope.trim() || `${cleanName}:exec`;
    if (!cleanName || !description.trim()) return;

    const parsedMax = maxAmountUsd.trim() ? Number(maxAmountUsd) : undefined;
    const constraints = {
      ...(parsedMax && !Number.isNaN(parsedMax) ? { maxAmountUsd: parsedMax } : {}),
      ...(readOnlySql ? { readOnlySql: true } : {}),
    };

    const summaryParts: string[] = [];
    if (constraints.maxAmountUsd !== undefined) {
      summaryParts.push(`Auto-approve up to $${constraints.maxAmountUsd}`);
    }
    if (constraints.readOnlySql) {
      summaryParts.push('Read-only SQL enforced');
    }

    const newRule: ToolRule = {
      id: `rule_${Date.now()}`,
      name: cleanName,
      scope: cleanScope,
      description: description.trim(),
      riskLevel,
      decision,
      constraintSummary: summaryParts.join(' · ') || 'No parameter guardrails',
      constraints,
      parameters: [
        {
          name: paramName.trim() || 'input',
          type: paramType,
          description: `Input parameter for ${cleanName}`,
          required: true,
        },
      ],
      sandboxResponse: {
        ok: true,
        tool: cleanName,
        executedAt: new Date().toISOString(),
      },
    };

    onUpdateAgent({ ...agent, rules: [...agent.rules, newRule] });
    setToolName('');
    setScope('');
    setDescription('');
    setMaxAmountUsd('');
    setReadOnlySql(false);
    setShowAddForm(false);
  };

  const allowCount = agent.rules.filter((r) => r.decision === 'allow').length;
  const approvalCount = agent.rules.filter((r) => r.decision === 'require_approval').length;
  const denyCount = agent.rules.filter((r) => r.decision === 'deny').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Agents / {agent.name} / Tool Permissions
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            {agent.name}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{agent.description}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Tool Rule
          </button>
          <button
            type="button"
            onClick={onOpenSandbox}
            className="inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
          >
            Test in Sandbox
          </button>
        </div>
      </div>

      {/* Run Guardrails & Budgets Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <label
            htmlFor="agent-env-select"
            className="block text-xs font-medium text-slate-500"
          >
            Environment
          </label>
          <select
            id="agent-env-select"
            value={agent.environment}
            onChange={(e) => handleEnvironmentChange(e.target.value as EnvironmentType)}
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="production">production</option>
            <option value="staging">staging</option>
            <option value="sandbox">sandbox</option>
          </select>
        </div>

        <div className="p-4">
          <label
            htmlFor="human-gate-select"
            className="block text-xs font-medium text-slate-500"
          >
            Human Approval Gate
          </label>
          <select
            id="human-gate-select"
            value={agent.requireHumanApprovalForAll ? 'required' : 'per_tool'}
            onChange={(e) =>
              onUpdateAgent({
                ...agent,
                requireHumanApprovalForAll: e.target.value === 'required',
              })
            }
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            <option value="required">Require for all tools</option>
            <option value="per_tool">Use per-tool matrix</option>
          </select>
        </div>

        <div className="p-4">
          <label
            htmlFor="max-calls-input"
            className="block text-xs font-medium text-slate-500"
          >
            Max Calls / Run
          </label>
          <input
            id="max-calls-input"
            type="number"
            min={1}
            max={50}
            value={agent.maxCallsPerRun}
            onChange={(e) => handleMaxCallsChange(Number(e.target.value))}
            className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm font-medium text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="p-4">
          <label
            htmlFor="daily-budget-input"
            className="block text-xs font-medium text-slate-500"
          >
            Daily Budget Cap (USD)
          </label>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              id="daily-budget-input"
              type="number"
              min={1}
              max={100000}
              value={agent.maxUsdPerDay}
              onChange={(e) => handleMaxSpendChange(Number(e.target.value))}
              className="w-24 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm font-medium text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
            />
            <span className="text-xs text-slate-500 tabular-nums">
              {allowCount} allow · {approvalCount} gate · {denyCount} deny
            </span>
          </div>
        </div>
      </div>

      {/* Add Custom Tool Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddTool}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900">Register New Tool Scope</h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Tool Function Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. create_invoice"
                value={toolName}
                onChange={(e) => setToolName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Scope Key</label>
              <input
                type="text"
                placeholder="e.g. billing:write"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Risk Level</label>
              <select
                value={riskLevel}
                onChange={(e) => setRiskLevel(e.target.value as RiskLevel)}
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">
              Tool Description (passed to model)
            </label>
            <input
              type="text"
              required
              placeholder="Describe what this tool does so the AI agent knows when to call it"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600">Primary Param</label>
              <input
                type="text"
                value={paramName}
                onChange={(e) => setParamName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">Param Type</label>
              <select
                value={paramType}
                onChange={(e) =>
                  setParamType(e.target.value as 'STRING' | 'NUMBER' | 'BOOLEAN')
                }
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="STRING">STRING</option>
                <option value="NUMBER">NUMBER</option>
                <option value="BOOLEAN">BOOLEAN</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Max Amount USD (optional)
              </label>
              <input
                type="number"
                placeholder="e.g. 100"
                value={maxAmountUsd}
                onChange={(e) => setMaxAmountUsd(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600">
                Default Decision
              </label>
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value as PermissionDecision)}
                className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                <option value="allow">Allow</option>
                <option value="require_approval">Require Approval</option>
                <option value="deny">Deny</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={readOnlySql}
                onChange={(e) => setReadOnlySql(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              Enforce read-only SQL guardrail on query inputs
            </label>

            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Save Tool Rule
            </button>
          </div>
        </form>
      )}

      {agent.requireHumanApprovalForAll && (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Human approval gate is active for this agent: tools marked Allow will pause for
            human confirmation before running. Tools marked Deny remain blocked.
          </span>
        </div>
      )}

      {/* Tool Permission Matrix Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-4 py-3">Tool & Scope</th>
                <th className="px-4 py-3">Risk</th>
                <th className="px-4 py-3">Parameter Guardrail</th>
                <th className="px-4 py-3">Policy Decision</th>
                <th className="px-4 py-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {agent.rules.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No tool permissions configured yet. Click &ldquo;Add Tool Rule&rdquo; to declare
                    a tool scope.
                  </td>
                </tr>
              ) : (
                agent.rules.map((rule) => (
                  <tr
                    key={rule.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {rule.name}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {rule.scope}
                        </span>
                      </div>
                      <p className="mt-1 max-w-md text-xs text-slate-600">
                        {rule.description}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      <span
                        className={`text-xs font-medium capitalize ${
                          rule.riskLevel === 'critical'
                            ? 'text-rose-700'
                            : rule.riskLevel === 'high'
                              ? 'text-amber-700'
                              : rule.riskLevel === 'medium'
                                ? 'text-slate-700'
                                : 'text-slate-500'
                        }`}
                      >
                        {rule.riskLevel}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span className="text-xs text-slate-600">
                        {rule.constraintSummary}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top whitespace-nowrap">
                      <div
                        role="group"
                        aria-label={`Policy decision for ${rule.name}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
                      >
                        {DECISION_OPTIONS.map((opt) => {
                          const active = rule.decision === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleDecisionChange(rule.id, opt.value)}
                              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                                active
                                  ? opt.value === 'allow'
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : opt.value === 'require_approval'
                                      ? 'bg-white text-amber-700 shadow-xs'
                                      : 'bg-white text-rose-700 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {active && opt.value === 'allow' && (
                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              )}
                              {active && opt.value === 'require_approval' && (
                                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                              )}
                              {active && opt.value === 'deny' && (
                                <ShieldOff className="h-3 w-3" aria-hidden="true" />
                              )}
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      {agent.requireHumanApprovalForAll && rule.decision === 'allow' && (
                        <p className="mt-1 text-xs text-amber-700">
                          Effective: Approval required
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        aria-label={`Remove ${rule.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
