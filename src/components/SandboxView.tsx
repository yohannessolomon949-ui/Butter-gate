import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Play,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import type {
  AgentProfile,
  AuditLogEntry,
  EvaluatedToolCall,
  SimulationResult,
} from '../types/scopegate.ts';

interface SandboxViewProps {
  agent: AgentProfile;
  onLogEntries: (entries: AuditLogEntry[]) => void;
}

export function SandboxView({ agent, onLogEntries }: SandboxViewProps) {
  const [prompt, setPrompt] = useState(
    agent.scenarios[0]?.prompt ??
      'Check order ORD-8841 and issue a $45 refund because one item arrived damaged.'
  );
  const [isRunning, setIsRunning] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [pendingDecisions, setPendingDecisions] = useState<
    Record<string, 'approved' | 'rejected'>
  >({});

  useEffect(() => {
    setPrompt(agent.scenarios[0]?.prompt ?? '');
    setResult(null);
    setError(null);
    setPendingDecisions({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent.id]);

  const recordAuditLogs = (
    sim: SimulationResult,
    calls: EvaluatedToolCall[],
    resolutionOverride?: Record<string, 'approved' | 'rejected'>
  ) => {
    if (calls.length === 0) return;
    const entries: AuditLogEntry[] = calls.map((call) => {
      let resolution: AuditLogEntry['resolution'] = 'auto';
      if (call.decision === 'deny') {
        resolution = 'blocked';
      } else if (call.decision === 'require_approval') {
        const choice = resolutionOverride?.[call.id] ?? call.approvalStatus;
        resolution = choice === 'approved' ? 'human_approved' : 'human_rejected';
      }
      return {
        id: `log_${call.id}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: call.timestamp,
        runId: sim.runId,
        agentId: sim.agentId,
        agentName: sim.agentName,
        prompt: sim.prompt,
        toolName: call.toolName,
        scope: call.scope,
        args: call.args,
        decision: call.decision,
        reason: call.reason,
        riskLevel: call.riskLevel,
        latencyMs: call.latencyMs,
        resolution,
      };
    });
    onLogEntries(entries);
  };

  const handleRunSimulation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim() || isRunning) return;

    setIsRunning(true);
    setError(null);
    setPendingDecisions({});

    try {
      const response = await fetch('/api/agent/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, prompt: prompt.trim() }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Request failed with status ${response.status}`);
      }

      const simResult = data as SimulationResult;
      setResult(simResult);

      if (!simResult.pendingHistory) {
        recordAuditLogs(simResult, simResult.toolCalls);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run simulation.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleResolveApprovals = async (
    nextDecisions: Record<string, 'approved' | 'rejected'>
  ) => {
    if (!result || !result.pendingHistory || isResolving) return;

    const pendingCalls = result.toolCalls.filter(
      (c) => c.decision === 'require_approval' && c.approvalStatus === 'pending'
    );
    const allDecided = pendingCalls.every((c) => nextDecisions[c.id] !== undefined);
    if (!allDecided) return;

    setIsResolving(true);
    setError(null);

    try {
      const response = await fetch('/api/agent/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent,
          pendingHistory: result.pendingHistory,
          evaluatedCalls: result.toolCalls,
          decisions: nextDecisions,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Resolution failed with status ${response.status}`);
      }

      const updated: SimulationResult = {
        ...result,
        agentText: data.agentText,
        latencyMs: result.latencyMs + (data.latencyMs ?? 0),
        promptTokens: result.promptTokens + (data.promptTokens ?? 0),
        outputTokens: result.outputTokens + (data.outputTokens ?? 0),
        toolCalls: data.toolCalls,
        pendingHistory: data.pendingHistory,
      };

      setResult(updated);
      setPendingDecisions({});
      if (!updated.pendingHistory) {
        recordAuditLogs(updated, updated.toolCalls, nextDecisions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve approval gate.');
    } finally {
      setIsResolving(false);
    }
  };

  const selectDecision = (callId: string, choice: 'approved' | 'rejected') => {
    const next = { ...pendingDecisions, [callId]: choice };
    setPendingDecisions(next);
    const pendingCalls =
      result?.toolCalls.filter(
        (c) => c.decision === 'require_approval' && c.approvalStatus === 'pending'
      ) ?? [];
    if (pendingCalls.every((c) => next[c.id] !== undefined)) {
      void handleResolveApprovals(next);
    }
  };

  const handleBulkDecision = (choice: 'approved' | 'rejected') => {
    const pendingCalls =
      result?.toolCalls.filter(
        (c) => c.decision === 'require_approval' && c.approvalStatus === 'pending'
      ) ?? [];
    if (pendingCalls.length === 0) return;
    const next: Record<string, 'approved' | 'rejected'> = {};
    for (const c of pendingCalls) {
      next[c.id] = choice;
    }
    setPendingDecisions(next);
    void handleResolveApprovals(next);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500">
          Agents / {agent.name} / Policy Sandbox
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Live Tool-Call Sandbox
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Send a real prompt to the AI agent. ScopeGate intercepts every declared function call
          before execution and enforces your rules.
        </p>
      </div>

      {/* Prompt Runner & Scenarios */}
      <form
        onSubmit={handleRunSimulation}
        className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 mr-1">Test Scenarios:</span>
          {agent.scenarios.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              onClick={() => setPrompt(scenario.prompt)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                prompt === scenario.prompt
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {scenario.title}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a user prompt to test agent tool permissions..."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isRunning || !prompt.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {isRunning ? 'Running Agent...' : 'Run Agent'}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-medium">Simulation Error</p>
            <p className="mt-0.5 text-xs text-rose-700">{error}</p>
          </div>
        </div>
      )}

      {isRunning && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
          <div className="h-4 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-16 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-16 w-full animate-pulse rounded bg-slate-100" />
        </div>
      )}

      {!isRunning && !result && !error && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">No simulation run yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Select a scenario above or type your own prompt, then click Run Agent to inspect
            policy enforcement.
          </p>
        </div>
      )}

      {!isRunning && result && (
        <div className="space-y-4">
          {/* Metrics Row */}
          <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Model</p>
              <p className="mt-1 font-mono text-sm font-medium text-slate-900">
                {result.modelUsed}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Tool Calls Intercepted</p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {result.toolCalls.length}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">Token Usage</p>
              <p className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums">
                {result.promptTokens + result.outputTokens} tokens
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs font-medium text-slate-500">End-to-End Latency</p>
              <p className="mt-1 font-mono text-sm font-medium text-slate-900 tabular-nums">
                {result.latencyMs} ms
              </p>
            </div>
          </div>

          {/* Intercepted Tool Calls */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center gap-2 text-xs">
                <h2 className="font-semibold text-slate-700">Intercepted Tool Call Trace</h2>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500">
                  {agent.requireHumanApprovalForAll
                    ? 'Human approval required for all tools'
                    : 'Per-tool policy mode'}
                </span>
              </div>

              {Boolean(result.pendingHistory) &&
                result.toolCalls.filter(
                  (c) => c.decision === 'require_approval' && c.approvalStatus === 'pending'
                ).length > 1 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => handleBulkDecision('rejected')}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Reject All
                    </button>
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => handleBulkDecision('approved')}
                      className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Approve All Pending
                    </button>
                  </div>
                )}
            </div>

            {result.toolCalls.length === 0 ? (
              <div className="px-4 py-6 text-sm text-slate-500">
                The agent answered directly without requesting any tool executions.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {result.toolCalls.map((call) => {
                  const isPending =
                    call.decision === 'require_approval' &&
                    call.approvalStatus === 'pending' &&
                    Boolean(result.pendingHistory);
                  const queuedChoice = pendingDecisions[call.id];

                  return (
                    <div key={call.id} className="p-4 space-y-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono text-sm font-semibold text-slate-900">
                            {call.toolName}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-slate-500">{call.scope}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {call.latencyMs} ms policy check
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-medium shrink-0">
                          {call.decision === 'allow' && (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Allowed
                            </span>
                          )}
                          {call.decision === 'require_approval' && (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                              {call.approvalStatus === 'approved'
                                ? 'Human Approved'
                                : call.approvalStatus === 'rejected'
                                  ? 'Human Rejected'
                                  : 'Approval Required'}
                            </span>
                          )}
                          {call.decision === 'deny' && (
                            <span className="inline-flex items-center gap-1 text-rose-700">
                              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                              Blocked
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="text-xs text-slate-600">
                        {call.reason}{' '}
                        <span className="font-mono text-slate-400">({call.matchedRule})</span>
                      </p>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-xs font-medium text-slate-500">
                            Requested Arguments
                          </p>
                          <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                            {JSON.stringify(call.args, null, 2)}
                          </pre>
                        </div>

                        <div>
                          <p className="mb-1 text-xs font-medium text-slate-500">
                            {call.sandboxOutput ? 'Sandbox Output' : 'Enforcement Result'}
                          </p>
                          <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                            {JSON.stringify(
                              call.sandboxOutput ?? {
                                executed: false,
                                status:
                                  call.decision === 'deny'
                                    ? 'blocked_by_policy'
                                    : call.approvalStatus ?? 'pending_human_review',
                              },
                              null,
                              2
                            )}
                          </pre>
                        </div>
                      </div>

                      {isPending && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
                          <span className="text-xs font-medium text-amber-900">
                            {queuedChoice
                              ? `Queued "${queuedChoice}" — decide remaining calls to continue.`
                              : 'Human review required to continue this agent run.'}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isResolving}
                              onClick={() => selectDecision(call.id, 'rejected')}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0 ${
                                queuedChoice === 'rejected'
                                  ? 'border-rose-600 bg-rose-50 text-rose-700'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={isResolving}
                              onClick={() => selectDecision(call.id, 'approved')}
                              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0 ${
                                queuedChoice === 'approved'
                                  ? 'bg-emerald-700'
                                  : 'bg-slate-900 hover:bg-slate-800'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {isResolving ? 'Resolving...' : 'Approve & Execute'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Agent Output */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <p className="text-xs font-semibold text-slate-500">Agent Final Response</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {result.agentText}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
