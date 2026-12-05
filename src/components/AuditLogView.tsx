import { useMemo, useState } from 'react';
import { Download, Search, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import type { AuditLogEntry, PermissionDecision } from '../types/scopegate.ts';

interface AuditLogViewProps {
  logs: AuditLogEntry[];
}

type StatusFilter = 'all' | PermissionDecision;

export function AuditLogView({ logs }: AuditLogViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (filter !== 'all' && entry.decision !== filter) return false;
      if (!query) return true;
      return (
        entry.toolName.toLowerCase().includes(query) ||
        entry.agentName.toLowerCase().includes(query) ||
        entry.scope.toLowerCase().includes(query) ||
        entry.reason.toLowerCase().includes(query)
      );
    });
  }, [logs, search, filter]);

  const handleExportCsv = () => {
    const header = [
      'timestamp',
      'agent',
      'tool',
      'scope',
      'decision',
      'resolution',
      'riskLevel',
      'latencyMs',
      'reason',
    ].join(',');
    const rows = filteredLogs.map((l) =>
      [
        l.timestamp,
        `"${l.agentName.replace(/"/g, '""')}"`,
        l.toolName,
        l.scope,
        l.decision,
        l.resolution ?? 'auto',
        l.riskLevel,
        l.latencyMs,
        `"${l.reason.replace(/"/g, '""')}"`,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scopegate-audit-log.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">Compliance / Execution Ledger</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Tool Execution Audit Log
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Structured record of every intercepted agent tool call, guardrail evaluation, and
            human approval decision.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredLogs.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download CSV
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by tool, scope, agent, or reason..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 self-start">
          {(
            [
              { id: 'all', label: 'All Events' },
              { id: 'allow', label: 'Allowed' },
              { id: 'require_approval', label: 'Approval' },
              { id: 'deny', label: 'Blocked' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Agent</th>
                <th className="px-4 py-3">Tool & Scope</th>
                <th className="px-4 py-3">Verdict</th>
                <th className="px-4 py-3 text-right">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No matching audit records found. Run a test in the Sandbox to generate live
                    entries.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  return (
                    <FragmentRow
                      key={entry.id}
                      entry={entry}
                      isExpanded={isExpanded}
                      onToggle={() => setExpandedId(isExpanded ? null : entry.id)}
                    />
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FragmentRow({
  entry,
  isExpanded,
  onToggle,
}: {
  entry: AuditLogEntry;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const formattedTime = new Date(entry.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer transition-colors hover:bg-slate-50/80"
      >
        <td className="px-4 py-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
          {formattedTime}
        </td>
        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
          {entry.agentName}
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          <span className="font-mono font-medium text-slate-900">{entry.toolName}</span>
          <span className="mx-1.5 text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-slate-500">{entry.scope}</span>
        </td>
        <td className="px-4 py-3 whitespace-nowrap">
          {entry.decision === 'allow' && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Allowed
            </span>
          )}
          {entry.decision === 'require_approval' && (
            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              {entry.resolution === 'human_approved'
                ? 'Approved'
                : entry.resolution === 'human_rejected'
                  ? 'Rejected'
                  : 'Pending'}
            </span>
          )}
          {entry.decision === 'deny' && (
            <span className="inline-flex items-center gap-1 font-medium text-rose-700">
              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
              Blocked
            </span>
          )}
        </td>
        <td className="px-4 py-3 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
          {entry.latencyMs} ms
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-slate-50/70">
          <td colSpan={5} className="px-4 py-3.5 space-y-2">
            <p className="text-xs text-slate-700">
              <span className="font-medium text-slate-900">Policy Reason:</span> {entry.reason}
            </p>
            <p className="text-xs text-slate-600">
              <span className="font-medium text-slate-900">Prompt:</span> {entry.prompt}
            </p>
            <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-xs text-slate-800">
              {JSON.stringify(entry.args, null, 2)}
            </pre>
          </td>
        </tr>
      )}
    </>
  );
}
