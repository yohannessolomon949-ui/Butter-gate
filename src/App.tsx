import { useEffect, useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { AuditLogView } from './components/AuditLogView.tsx';
import { PoliciesView } from './components/PoliciesView.tsx';
import { SandboxView } from './components/SandboxView.tsx';
import { SdkView } from './components/SdkView.tsx';
import { DEFAULT_AGENTS, INITIAL_AUDIT_LOGS } from './lib/defaultData.ts';
import { generateSdkConfig } from './lib/sdkGenerator.ts';
import type { AgentProfile, AuditLogEntry } from './types/scopegate.ts';

type ActiveSection = 'policies' | 'sandbox' | 'audit' | 'sdk';

const AGENTS_STORAGE_KEY = 'scopegate_agents_v2';
const LOGS_STORAGE_KEY = 'scopegate_logs_v1';

export default function App() {
  const [agents, setAgents] = useState<AgentProfile[]>(() => {
    try {
      const saved = localStorage.getItem(AGENTS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback to defaults
    }
    return DEFAULT_AGENTS;
  });

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem(LOGS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fallback to initial logs
    }
    return INITIAL_AUDIT_LOGS;
  });

  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    () => agents[0]?.id ?? DEFAULT_AGENTS[0].id
  );
  const [activeSection, setActiveSection] = useState<ActiveSection>('policies');
  const [creatingAgent, setCreatingAgent] = useState(false);
  const [newAgentName, setNewAgentName] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(AGENTS_STORAGE_KEY, JSON.stringify(agents));
    } catch {
      // Ignore storage quota errors
    }
  }, [agents]);

  useEffect(() => {
    try {
      localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(auditLogs));
    } catch {
      // Ignore storage quota errors
    }
  }, [auditLogs]);

  const activeAgent =
    agents.find((a) => a.id === selectedAgentId) ?? agents[0] ?? DEFAULT_AGENTS[0];

  const handleUpdateAgent = (updated: AgentProfile) => {
    setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  const handleCreateAgent = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAgentName.trim();
    if (!clean) return;
    const slug = clean
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const created: AgentProfile = {
      id: `agent_${Date.now()}`,
      name: clean,
      slug: slug || 'custom-agent',
      description: 'Custom AI agent profile with configurable tool permissions and budgets.',
      environment: 'sandbox',
      requireHumanApprovalForAll: true,
      maxCallsPerRun: 5,
      maxUsdPerDay: 50,
      spentTodayUsd: 0,
      rules: [
        {
          id: `rule_${Date.now()}`,
          name: 'read_workspace_status',
          scope: 'workspace:read',
          description: 'Read current workspace configuration and service health.',
          riskLevel: 'low',
          decision: 'allow',
          constraintSummary: 'Read-only workspace check',
          constraints: {},
          parameters: [
            {
              name: 'service',
              type: 'STRING',
              description: 'Service name to inspect',
              required: true,
            },
          ],
          sandboxResponse: {
            healthy: true,
            region: 'eu-west-2',
          },
        },
      ],
      scenarios: [
        {
          id: `sc_${Date.now()}`,
          title: 'Workspace health check',
          prompt: 'Check the workspace status for the billing-api service.',
          expectedOutcome: 'read_workspace_status allowed',
        },
      ],
    };
    setAgents((prev) => [...prev, created]);
    setSelectedAgentId(created.id);
    setNewAgentName('');
    setCreatingAgent(false);
    setActiveSection('policies');
  };

  const handleAppendLogs = (entries: AuditLogEntry[]) => {
    setAuditLogs((prev) => [...entries, ...prev]);
  };

  const handleExportActiveConfig = () => {
    const code = generateSdkConfig(activeAgent);
    const blob = new Blob([code], { type: 'text/typescript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeAgent.slug}.scopegate.ts`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResetDefaults = () => {
    setAgents(DEFAULT_AGENTS);
    setAuditLogs(INITIAL_AUDIT_LOGS);
    setSelectedAgentId(DEFAULT_AGENTS[0].id);
    setCreatingAgent(false);
    setNewAgentName('');
  };

  const navItems: { id: ActiveSection; label: string }[] = [
    { id: 'policies', label: 'Policies' },
    { id: 'sandbox', label: 'Sandbox' },
    { id: 'audit', label: 'Audit Log' },
    { id: 'sdk', label: 'TypeScript SDK' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand — 4 single-line nav links — 1 primary CTA */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 sm:gap-8 border-b border-slate-200 bg-white px-4 sm:px-6">
        <a
          href="#policies"
          onClick={(e) => {
            e.preventDefault();
            setActiveSection('policies');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          ScopeGate
        </a>

        <nav
          aria-label="Primary sections"
          className="flex items-center gap-4 sm:gap-6 overflow-x-auto"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`border-b-2 py-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-blue-600 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleExportActiveConfig}
            className="rounded-lg bg-slate-900 px-3 py-1.5 sm:px-4 sm:py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Export Config
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Mobile / Tablet Agent Selector */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
          {agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => setSelectedAgentId(agent.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                agent.id === activeAgent.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {agent.name}
            </button>
          ))}
        </div>

        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between px-2">
              <span className="text-xs font-semibold text-slate-500">Agent Profiles</span>
              <button
                type="button"
                onClick={() => setCreatingAgent((prev) => !prev)}
                aria-label="Create new agent profile"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {creatingAgent && (
              <form onSubmit={handleCreateAgent} className="space-y-2 px-1">
                <input
                  type="text"
                  required
                  placeholder="Agent name..."
                  value={newAgentName}
                  onChange={(e) => setNewAgentName(e.target.value)}
                  className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="flex-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatingAgent(false)}
                    className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1">
              {agents.map((agent) => {
                const isSelected = agent.id === activeAgent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => setSelectedAgentId(agent.id)}
                    className={`w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <p className="truncate text-sm font-medium text-slate-900">{agent.name}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                      {agent.environment} · {agent.rules.length} tools
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="px-2 text-xs text-slate-500 space-y-1">
              <div className="flex items-center justify-between">
                <span>Audit Events</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {auditLogs.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Daily Spend</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  ${activeAgent.spentTodayUsd.toFixed(2)} / ${activeAgent.maxUsdPerDay}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Defaults
            </button>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-6 lg:p-8">
          <div className="mx-auto max-w-5xl">
            {activeSection === 'policies' && (
              <PoliciesView
                agent={activeAgent}
                onUpdateAgent={handleUpdateAgent}
                onOpenSandbox={() => setActiveSection('sandbox')}
              />
            )}
            {activeSection === 'sandbox' && (
              <SandboxView agent={activeAgent} onLogEntries={handleAppendLogs} />
            )}
            {activeSection === 'audit' && <AuditLogView logs={auditLogs} />}
            {activeSection === 'sdk' && <SdkView agent={activeAgent} />}
          </div>
        </main>
      </div>
    </div>
  );
}
