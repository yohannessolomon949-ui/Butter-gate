import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { generateMiddlewareSnippet, generateSdkConfig } from '../lib/sdkGenerator.ts';
import type { AgentProfile } from '../types/scopegate.ts';

interface SdkViewProps {
  agent: AgentProfile;
}

export function SdkView({ agent }: SdkViewProps) {
  const [activeTab, setActiveTab] = useState<'config' | 'middleware'>('config');
  const [copied, setCopied] = useState(false);

  const code =
    activeTab === 'config'
      ? generateSdkConfig(agent)
      : generateMiddlewareSnippet(agent);
  const filename =
    activeTab === 'config' ? 'scopegate.config.ts' : 'agent-middleware.ts';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/typescript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Agents / {agent.name} / TypeScript SDK
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Drop-In TypeScript SDK
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Live-generated TypeScript configuration and Gemini middleware synchronized with your
            active tool policies and spend budgets.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download {filename}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="inline-flex items-center gap-1 rounded-md bg-slate-200/70 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`rounded px-3 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'config'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              scopegate.config.ts
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('middleware')}
              className={`rounded px-3 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'middleware'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              agent-middleware.ts
            </button>
          </div>

          <span className="hidden sm:inline font-mono text-xs text-slate-500">
            npm install @scopegate/sdk @google/genai
          </span>
        </div>

        <pre className="overflow-x-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
