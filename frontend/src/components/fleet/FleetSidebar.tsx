import { Search, X } from 'lucide-react';
import type { AgentType, SessionRecord } from '../../types/agenthub';
import {
  AGENT_TYPES,
  filterSessions,
  formatRelativeTime,
  getStatusLabel,
  shortenWorkdir,
  sortSessionsByPriority,
} from '../../utils/fleet';

interface FleetSidebarProps {
  sessions: readonly SessionRecord[];
  activeSessionId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  agentFilter: AgentType | 'all';
  onAgentFilterChange: (filter: AgentType | 'all') => void;
  onSelectSession: (id: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  nowMs: number;
}

function getStatusTextClass(session: SessionRecord): string {
  if (session.status === 'waiting_input') return 'text-amber-600 dark:text-amber-400';
  if (session.status === 'error') return 'text-red-600 dark:text-red-400';
  if (session.status === 'running') return 'text-emerald-600 dark:text-emerald-400';
  if (session.status === 'done' && session.unread_done) return 'text-sky-600 dark:text-sky-400';
  return 'text-slate-500 dark:text-slate-400';
}

function getGroupTitle(session: SessionRecord): 'attention' | 'active' | 'idle' {
  if (
    session.status === 'waiting_input' ||
    session.status === 'error' ||
    (session.status === 'done' && session.unread_done)
  ) {
    return 'attention';
  }
  if (session.status === 'running' || session.status === 'starting') {
    return 'active';
  }
  return 'idle';
}

export function FleetSidebar({
  sessions,
  activeSessionId,
  searchQuery,
  onSearchChange,
  agentFilter,
  onAgentFilterChange,
  onSelectSession,
  searchInputRef,
  nowMs,
}: FleetSidebarProps) {
  const sorted = sortSessionsByPriority(sessions);
  const filtered = filterSessions(sorted, searchQuery, agentFilter);

  const rawGroups: Array<{
    key: 'attention' | 'active' | 'idle';
    label: string;
    items: SessionRecord[];
  }> = [
    {
      key: 'attention',
      label: 'Needs attention',
      items: filtered.filter((s) => getGroupTitle(s) === 'attention'),
    },
    {
      key: 'active',
      label: 'Running',
      items: filtered.filter((s) => getGroupTitle(s) === 'active'),
    },
    {
      key: 'idle',
      label: 'Idle & exited',
      items: filtered.filter((s) => getGroupTitle(s) === 'idle'),
    },
  ];
  const groups = rawGroups.filter((g) => g.items.length > 0);

  return (
    <aside
      aria-label="Agent session fleet"
      className="w-64 shrink-0 flex flex-col bg-white dark:bg-[#0F131B] border-r border-slate-200 dark:border-[#1E2532] min-h-0"
    >
      {/* Search & Agent Filter */}
      <div className="p-3 border-b border-slate-200 dark:border-[#1E2532] space-y-2.5">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter sessions (/)"
            aria-label="Filter sessions"
            className="w-full h-8 pl-8 pr-7 text-xs rounded-md bg-slate-50 dark:bg-[#141A25] border border-slate-200 dark:border-[#232B3A] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear session filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by agent type">
          {(['all', ...AGENT_TYPES] as const).map((type) => {
            const active = agentFilter === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => onAgentFilterChange(type)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#19202D]'
                }`}
              >
                {type === 'all' ? 'All' : type}
              </button>
            );
          })}
        </div>
      </div>

      {/* Priority Session List */}
      <nav className="flex-1 overflow-y-auto py-2" aria-label="Priority sorted sessions">
        {groups.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              No matching sessions
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Adjust your filter or launch a new agent pane.
            </p>
            {(searchQuery || agentFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  onAgentFilterChange('all');
                }}
                className="mt-3 px-2.5 py-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.key}>
                <div className="px-3 pb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>{group.label}</span>
                  <span className="font-mono tabular-nums">{group.items.length}</span>
                </div>

                <ul className="space-y-0.5 px-1.5">
                  {group.items.map((session) => {
                    const isSelected = session.id === activeSessionId;
                    const priorityIdx = sorted.findIndex((s) => s.id === session.id);
                    const isLiveTelemetry =
                      session.status === 'running' || session.status === 'waiting_input';

                    return (
                      <li key={session.id}>
                        <button
                          type="button"
                          onClick={() => onSelectSession(session.id)}
                          aria-current={isSelected ? 'true' : undefined}
                          className={`w-full text-left px-2.5 py-2 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 ${
                            isSelected
                              ? 'bg-slate-100 dark:bg-[#192130] text-slate-950 dark:text-slate-50'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#141A25]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {isLiveTelemetry && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    session.status === 'waiting_input'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              <span className="text-xs font-semibold truncate">{session.name}</span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-[11px]">
                              {session.unread_msgs > 0 && (
                                <span
                                  className="text-sky-600 dark:text-sky-400 font-semibold"
                                  title={`${session.unread_msgs} unread inbox messages`}
                                >
                                  {session.unread_msgs}m
                                </span>
                              )}
                              {priorityIdx >= 0 && priorityIdx < 9 && (
                                <span className="text-slate-400 dark:text-slate-600">
                                  ⌥{priorityIdx + 1}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                            <span className={`font-medium truncate ${getStatusTextClass(session)}`}>
                              {getStatusLabel(session)}
                            </span>
                            <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                              {formatRelativeTime(session.last_activity_at, nowMs)}
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-500 truncate">
                            <span className="font-mono shrink-0">{session.agent_type}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate font-mono">{shortenWorkdir(session.workdir)}</span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>
    </aside>
  );
}
