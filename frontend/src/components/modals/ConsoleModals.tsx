import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { AgentType, CreateSessionInput, WakePolicy } from '../../types/agenthub';
import { AGENT_TYPES, validateSessionInput } from '../../utils/fleet';
import { getAgentDisplayName, HOOK_CONFIG_TEMPLATES } from '../../services/daemonSimulator';

interface NewSessionModalProps {
  existingNames: readonly string[];
  onClose: () => void;
  onCreate: (input: CreateSessionInput) => void;
}

export function NewSessionModal({ existingNames, onClose, onCreate }: NewSessionModalProps) {
  const [name, setName] = useState('');
  const [agentType, setAgentType] = useState<AgentType>('claude');
  const [workdir, setWorkdir] = useState('~/work/multi-agents');
  const [wakePolicy, setWakePolicy] = useState<WakePolicy>('auto');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateSessionInput(name, workdir, existingNames);
    if (validationError) {
      setError(validationError);
      return;
    }
    onCreate({
      name: name.trim(),
      agent_type: agentType,
      workdir: workdir.trim(),
      wake_policy: agentType === 'shell' ? 'notify_only' : wakePolicy,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-session-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg bg-white dark:bg-[#11151E] border border-slate-200 dark:border-[#242D3E] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2532] flex items-center justify-between">
          <div>
            <h2 id="new-session-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Launch Agent Session
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Spawns an isolated tmux pane (`-L agenthub -f /dev/null`) from whitelisted templates.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new session dialog"
            className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C2434]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="new-session-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Session name
            </label>
            <input
              id="new-session-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. claude-tests"
              className="w-full h-9 px-3 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Whitelisted agent template
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {AGENT_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => {
                    setAgentType(type);
                    if (type === 'shell') setWakePolicy('notify_only');
                  }}
                  className={`px-2.5 py-2 text-xs font-medium rounded-md border text-left transition-colors ${
                    agentType === type
                      ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-[#263042] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#18202D]'
                  }`}
                >
                  <div className="font-mono">{type}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    {getAgentDisplayName(type)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="new-session-workdir"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Working directory
            </label>
            <input
              id="new-session-workdir"
              type="text"
              value={workdir}
              onChange={(e) => {
                setWorkdir(e.target.value);
                if (error) setError(null);
              }}
              className="w-full h-9 px-3 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div>
            <label
              htmlFor="new-session-wake"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Wakeup policy
            </label>
            <select
              id="new-session-wake"
              value={agentType === 'shell' ? 'notify_only' : wakePolicy}
              disabled={agentType === 'shell'}
              onChange={(e) => setWakePolicy(e.target.value as WakePolicy)}
              className="w-full h-9 px-3 text-xs rounded-md bg-slate-50 dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:border-sky-500"
            >
              <option value="auto">Auto-wake (4-guardrail protected)</option>
              <option value="notify_only">Notify only (never send-keys)</option>
            </select>
            {agentType === 'shell' && (
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Shell sessions are locked to notify_only to prevent command injection.
              </p>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2332] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors"
            >
              Create session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface HookConfigModalProps {
  initialTab: 'claude' | 'agy' | 'mcp';
  onClose: () => void;
}

export function HookConfigModal({ initialTab, onClose }: HookConfigModalProps) {
  const [tab, setTab] = useState<'claude' | 'agy' | 'mcp'>(initialTab);
  const [copied, setCopied] = useState(false);

  const template = HOOK_CONFIG_TEMPLATES[tab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(template.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hook-config-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-lg bg-white dark:bg-[#11151E] border border-slate-200 dark:border-[#242D3E] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1E2532] flex items-center justify-between">
          <div>
            <h2 id="hook-config-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Non-Invasive Hook & MCP Config
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              AgentHub prints templates without mutating your global agent settings.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hook config dialog"
            className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C2434]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#161C27]">
              {(['claude', 'agy', 'mcp'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setTab(key);
                    setCopied(false);
                  }}
                  className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    tab === key
                      ? 'bg-white dark:bg-[#232B3A] text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {HOOK_CONFIG_TEMPLATES[key].title}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3448] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1B2332] whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>

          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Target file: {template.pathHint} · CLI equivalent: `agenthub hook-config {tab === 'mcp' ? 'claude' : tab}`
          </div>

          <pre className="p-4 rounded-md bg-[#0B0E14] text-slate-200 border border-[#1E2532] font-mono text-xs overflow-x-auto leading-relaxed">
            {template.content}
          </pre>
        </div>
      </div>
    </div>
  );
}

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS: ReadonlyArray<{ keys: string; label: string }> = [
  { keys: 'Alt + 1..9', label: 'Jump to session by priority rank' },
  { keys: 'J / K', label: 'Next / previous session in priority order' },
  { keys: 'G', label: 'Toggle Focus terminal and Grid Peek overview' },
  { keys: 'B', label: 'Toggle Message Bus drawer' },
  { keys: 'N', label: 'Open New Session dialog' },
  { keys: '/', label: 'Focus Fleet session filter' },
  { keys: '?', label: 'Show or hide keyboard shortcuts' },
];

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg bg-white dark:bg-[#11151E] border border-slate-200 dark:border-[#242D3E] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2532] flex items-center justify-between">
          <h2 id="shortcuts-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C2434]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-[#1A202D] px-5 py-2">
          {SHORTCUTS.map((item) => (
            <li key={item.keys} className="py-2.5 flex items-center justify-between gap-4 text-xs">
              <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
              <kbd className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-[#19202E] border border-slate-200 dark:border-[#2B3548] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                {item.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
