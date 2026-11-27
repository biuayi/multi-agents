import { useMemo, useState } from 'react';
import { AlertTriangle, Check, RotateCcw, Send, ShieldAlert, X } from 'lucide-react';
import type { BusMessage, CircuitBreakerState, SessionRecord } from '../../types/agenthub';
import { formatRelativeTime } from '../../utils/fleet';

interface MessageBusDrawerProps {
  sessions: readonly SessionRecord[];
  activeSessionId: string | null;
  messages: readonly BusMessage[];
  circuit: CircuitBreakerState;
  composeTargetId: string;
  onComposeTargetChange: (id: string) => void;
  onSendMessage: (params: {
    fromSessionId: string;
    toSessionId: string;
    body: string;
    wake: boolean;
    threadId?: string;
  }) => void;
  onAckMessage: (messageId: number) => void;
  onResetCircuit: () => void;
  onClose: () => void;
  nowMs: number;
}

type BusFilter = 'all' | 'focused' | 'unread';

function formatDeliveryLabel(method: BusMessage['delivery_method']): string {
  switch (method) {
    case 'woken':
      return 'Woken';
    case 'notify_only':
      return 'Notify only';
    case 'read':
      return 'Read';
    case 'queued':
      return 'Queued';
  }
}

export function MessageBusDrawer({
  sessions,
  activeSessionId,
  messages,
  circuit,
  composeTargetId,
  onComposeTargetChange,
  onSendMessage,
  onAckMessage,
  onResetCircuit,
  onClose,
  nowMs,
}: MessageBusDrawerProps) {
  const [filter, setFilter] = useState<BusFilter>('all');
  const [fromId, setFromId] = useState<string>('operator');
  const [body, setBody] = useState('');
  const [wake, setWake] = useState(true);
  const [replyThreadId, setReplyThreadId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const targetSession = useMemo(
    () => sessions.find((s) => s.id === composeTargetId) ?? sessions[0] ?? null,
    [sessions, composeTargetId],
  );

  const visibleMessages = useMemo(() => {
    return messages.filter((msg) => {
      if (filter === 'unread') return msg.status !== 'acked';
      if (filter === 'focused' && activeSessionId) {
        return msg.from_session_id === activeSessionId || msg.to_session_id === activeSessionId;
      }
      return true;
    });
  }, [messages, filter, activeSessionId]);

  const guardrailPreview = useMemo(() => {
    if (!wake || !targetSession) return null;
    if (circuit.open) return 'Circuit breaker open — message will queue as notify_only.';
    if (targetSession.agent_type === 'shell') {
      return 'Guardrail 1: Shell panes cannot be woken (will downgrade to notify_only).';
    }
    if (targetSession.status_reason === 'rate_limited') {
      return 'Guardrail 1: Target is rate-limited (will downgrade to notify_only).';
    }
    if (targetSession.status === 'exited') {
      return 'Target pane has exited (will queue as notify_only).';
    }
    if (fromId === targetSession.id) {
      return 'Self-wakeup blocked by loop guard (will queue as notify_only).';
    }
    return null;
  }, [wake, targetSession, circuit.open, fromId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSession) {
      setFormError('Select a recipient session.');
      return;
    }
    const trimmed = body.trim();
    if (!trimmed) {
      setFormError('Message body cannot be empty.');
      return;
    }
    setFormError(null);
    onSendMessage({
      fromSessionId: fromId,
      toSessionId: targetSession.id,
      body: trimmed,
      wake,
      threadId: replyThreadId ?? undefined,
    });
    setBody('');
    setReplyThreadId(null);
  };

  return (
    <aside
      aria-label="Cross-agent message bus"
      className="w-80 lg:w-96 shrink-0 flex flex-col bg-white dark:bg-[#0F131B] border-l border-slate-200 dark:border-[#1E2532] min-h-0"
    >
      {/* Header */}
      <div className="h-10 shrink-0 px-4 flex items-center justify-between border-b border-slate-200 dark:border-[#1E2532]">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Message Bus
          </h2>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            {circuit.global_wakes_last_min}/20 wakes/min
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close message bus drawer"
          className="h-7 w-7 inline-flex items-center justify-center rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#19202D] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Circuit Breaker Alert Banner (only shown when open) */}
      {circuit.open && (
        <div
          role="alert"
          className="px-4 py-3 bg-red-50 dark:bg-red-950/35 border-b border-red-200 dark:border-red-900/60 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-semibold text-red-800 dark:text-red-300">
                Wakeup circuit breaker open
              </p>
              <p className="mt-0.5 text-[11px] text-red-700 dark:text-red-400">
                {circuit.reason ?? 'Automatic wakeup paused; messages downgraded to notify_only.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetCircuit}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded bg-red-600 text-white hover:bg-red-500 whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-[#1E2532] flex items-center justify-between">
        <div role="tablist" aria-label="Filter bus messages" className="flex items-center gap-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'focused', label: 'Focused' },
              { id: 'unread', label: 'Unacked' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-slate-900 text-white dark:bg-[#232B3A] dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#19202D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
          {visibleMessages.length} msgs
        </span>
      </div>

      {/* Timeline List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1A202D]">
        {visibleMessages.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              No messages in this view
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Send a message below or via `agenthub send` / MCP `send_message`.
            </p>
          </div>
        ) : (
          visibleMessages.map((msg) => (
            <div key={msg.id} className="px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-[#131823] transition-colors">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                  {msg.from_name} <span className="text-slate-400">→</span> {msg.to_name}
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                  {formatRelativeTime(msg.created_at, nowMs)}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <span>#{msg.id}</span>
                <span aria-hidden="true">·</span>
                <span>{msg.thread_id}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">hop {msg.hop_count}/12</span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    msg.delivery_method === 'woken'
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : msg.delivery_method === 'notify_only'
                        ? 'text-amber-600 dark:text-amber-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                  }
                >
                  {formatDeliveryLabel(msg.delivery_method)}
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300 break-words">
                {msg.body}
              </p>

              {msg.downgrade_reason && (
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>{msg.downgrade_reason}</span>
                </p>
              )}

              <div className="mt-2 flex items-center gap-3 text-[11px]">
                {msg.status !== 'acked' ? (
                  <button
                    type="button"
                    onClick={() => onAckMessage(msg.id)}
                    className="inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <Check className="w-3 h-3" />
                    <span>Ack</span>
                  </button>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">Acked</span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setReplyThreadId(msg.thread_id);
                    onComposeTargetChange(msg.from_session_id === 'operator' ? msg.to_session_id : msg.from_session_id);
                  }}
                  className="font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:underline"
                >
                  Reply in thread
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Compose Form */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 p-3.5 border-t border-slate-200 dark:border-[#1E2532] bg-slate-50/70 dark:bg-[#111620] space-y-2.5"
      >
        {replyThreadId && (
          <div className="flex items-center justify-between text-[11px] font-mono text-sky-600 dark:text-sky-400">
            <span>Replying to {replyThreadId}</span>
            <button
              type="button"
              onClick={() => setReplyThreadId(null)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              Clear
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="bus-from"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              From
            </label>
            <select
              id="bus-from"
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="w-full h-8 px-2 text-xs font-mono rounded-md bg-white dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            >
              <option value="operator">operator</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bus-to"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
            >
              To peer
            </label>
            <select
              id="bus-to"
              value={targetSession?.id ?? ''}
              onChange={(e) => onComposeTargetChange(e.target.value)}
              className="w-full h-8 px-2 text-xs font-mono rounded-md bg-white dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.agent_type})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="bus-body" className="sr-only">
            Message body
          </label>
          <textarea
            id="bus-body"
            rows={2}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              if (formError) setFormError(null);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                handleSubmit(e);
              }
            }}
            placeholder="Dispatch task or context to peer (⌘+Enter)..."
            className="w-full px-2.5 py-2 text-xs rounded-md bg-white dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 resize-none"
          />
        </div>

        {guardrailPreview && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{guardrailPreview}</span>
          </p>
        )}

        {formError && (
          <p role="alert" className="text-[11px] text-red-600 dark:text-red-400">
            {formError}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={wake}
              onChange={(e) => setWake(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-500"
            />
            <span>Guarded auto-wake</span>
          </label>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
