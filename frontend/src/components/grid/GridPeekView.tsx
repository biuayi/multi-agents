import { ArrowUpRight, MessageSquare, RotateCcw } from 'lucide-react';
import type { SessionRecord } from '../../types/agenthub';
import {
  formatRelativeTime,
  getStatusLabel,
  shortenWorkdir,
  sortSessionsByPriority,
} from '../../utils/fleet';

interface GridPeekViewProps {
  sessions: readonly SessionRecord[];
  activeSessionId: string | null;
  onFocusSession: (id: string) => void;
  onMessageSession: (id: string) => void;
  onRestartSession: (id: string) => void;
  nowMs: number;
}

function getCardStatusStyle(session: SessionRecord): string {
  if (session.status === 'waiting_input') return 'text-amber-600 dark:text-amber-400';
  if (session.status === 'error') return 'text-red-600 dark:text-red-400';
  if (session.status === 'running') return 'text-emerald-600 dark:text-emerald-400';
  if (session.status === 'done' && session.unread_done) return 'text-sky-600 dark:text-sky-400';
  return 'text-slate-500 dark:text-slate-400';
}

export function GridPeekView({
  sessions,
  activeSessionId,
  onFocusSession,
  onMessageSession,
  onRestartSession,
  nowMs,
}: GridPeekViewProps) {
  const sorted = sortSessionsByPriority(sessions);

  if (sorted.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-slate-50 dark:bg-[#0B0E14]">
        <div className="text-center max-w-sm">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No sessions running
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Launch a Claude Code, Codex, OpenCode, agy, or Shell session to monitor live output cards here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Grid Peek overview"
      className="flex-1 overflow-y-auto p-5 bg-slate-50 dark:bg-[#0B0E14]"
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-4 max-w-[1600px] mx-auto">
        {sorted.map((session) => {
          const isSelected = session.id === activeSessionId;
          const isLive = session.status === 'running' || session.status === 'waiting_input';

          return (
            <article
              key={session.id}
              data-testid={`grid-card-${session.name}`}
              className={`flex flex-col rounded-lg overflow-hidden bg-white dark:bg-[#11151E] border transition-colors ${
                isSelected
                  ? 'border-sky-500/70 dark:border-sky-400/60'
                  : 'border-slate-200 dark:border-[#1E2532] hover:border-slate-300 dark:hover:border-[#2E384B]'
              }`}
            >
              {/* Card Header */}
              <div className="px-4 pt-3.5 pb-2.5 border-b border-slate-100 dark:border-[#1A202D]">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onFocusSession(session.id)}
                    className="flex items-center gap-2 min-w-0 text-left group focus-visible:outline-2 focus-visible:outline-sky-500 rounded"
                  >
                    {isLive && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          session.status === 'waiting_input' ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 truncate transition-colors">
                      {session.name}
                    </h2>
                  </button>

                  <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${getCardStatusStyle(session)}`}>
                    {getStatusLabel(session)}
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                  <span className="shrink-0">{session.agent_type}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{shortenWorkdir(session.workdir)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums shrink-0">
                    {formatRelativeTime(session.last_activity_at, nowMs)}
                  </span>
                </div>
              </div>

              {/* 6-8 line ANSI-stripped live preview */}
              <button
                type="button"
                onClick={() => onFocusSession(session.id)}
                aria-label={`Focus terminal for ${session.name}`}
                className="flex-1 text-left px-4 py-3 bg-[#0D1118] text-slate-300 font-mono text-[11.5px] leading-5 overflow-hidden hover:bg-[#101620] transition-colors focus-visible:outline-2 focus-visible:outline-sky-500"
              >
                <pre className="m-0 font-mono whitespace-pre-wrap break-words line-clamp-6">
                  {session.last_preview.slice(-6).join('\n') || '(no output yet)'}
                </pre>
              </button>

              {/* Card Footer Actions */}
              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-[#1A202D] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums min-w-0 truncate">
                  <span className="whitespace-nowrap shrink-0">
                    {session.unread_msgs > 0 ? `${session.unread_msgs} unread` : 'Inbox clear'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {session.wake_policy === 'auto' ? 'Auto-wake' : 'Notify only'}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {session.status === 'exited' && (
                    <button
                      type="button"
                      onClick={() => onRestartSession(session.id)}
                      aria-label={`Restart ${session.name}`}
                      title="Restart session"
                      className="h-7 w-7 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2332] rounded transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onMessageSession(session.id)}
                    aria-label={`Message ${session.name}`}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2332] rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Message</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onFocusSession(session.id)}
                    aria-label={`Open ${session.name} in Focus view`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-[#1C2434] hover:bg-slate-200 dark:hover:bg-[#253045] rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Focus</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
