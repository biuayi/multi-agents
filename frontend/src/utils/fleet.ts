import type {
  AgentType,
  BusMessage,
  CircuitBreakerState,
  DeliveryMethod,
  SessionRecord,
} from '../types/agenthub';

const SHELL_COMMANDS = new Set(['bash', 'zsh', 'sh', 'fish', 'dash']);
const HUMAN_INPUT_GUARD_MS = 10_000;
const GLOBAL_WAKE_LIMIT = 20;
const SESSION_WAKE_LIMIT = 10;
const MAX_THREAD_HOPS = 12;

export const AGENT_TYPES: readonly AgentType[] = [
  'claude',
  'codex',
  'opencode',
  'agy',
  'shell',
] as const;

export function getSessionUrgencyRank(session: SessionRecord): number {
  if (session.status === 'waiting_input') return 0;
  if (session.status === 'error') return 1;
  if (session.status === 'done' && session.unread_done) return 2;
  if (session.status === 'running') return 3;
  if (session.status === 'done') return 4;
  if (session.status === 'idle') return 5;
  if (session.status === 'starting') return 6;
  return 7; // exited
}

export function sortSessionsByPriority(sessions: readonly SessionRecord[]): SessionRecord[] {
  return [...sessions].sort((a, b) => {
    const rankDiff = getSessionUrgencyRank(a) - getSessionUrgencyRank(b);
    if (rankDiff !== 0) return rankDiff;
    if (a.unread_msgs !== b.unread_msgs) return b.unread_msgs - a.unread_msgs;
    return b.last_activity_at - a.last_activity_at;
  });
}

export function filterSessions(
  sessions: readonly SessionRecord[],
  query: string,
  agentFilter: AgentType | 'all',
): SessionRecord[] {
  const normalized = query.trim().toLowerCase();
  return sessions.filter((session) => {
    if (agentFilter !== 'all' && session.agent_type !== agentFilter) {
      return false;
    }
    if (!normalized) return true;
    return (
      session.name.toLowerCase().includes(normalized) ||
      session.workdir.toLowerCase().includes(normalized) ||
      session.agent_type.toLowerCase().includes(normalized) ||
      getStatusLabel(session).toLowerCase().includes(normalized)
    );
  });
}

export function getStatusLabel(session: SessionRecord): string {
  if (session.status === 'waiting_input') {
    if (session.status_reason === 'rate_limited') return 'Rate limited';
    if (session.status_reason === 'permission') return 'Permission';
    return 'Waiting input';
  }
  if (session.status === 'running') return 'Running';
  if (session.status === 'done') return session.unread_done ? 'Done · unread' : 'Done';
  if (session.status === 'idle') return 'Idle';
  if (session.status === 'starting') return 'Starting';
  if (session.status === 'error') return 'Error';
  return session.exit_code !== null ? `Exited (${session.exit_code})` : 'Exited';
}

export function getAttentionCount(sessions: readonly SessionRecord[]): number {
  return sessions.filter(
    (s) =>
      s.status === 'waiting_input' ||
      s.status === 'error' ||
      (s.status === 'done' && s.unread_done),
  ).length;
}

export function getNextAttentionSessionId(
  sessions: readonly SessionRecord[],
  currentId: string | null,
  direction: 1 | -1,
): string | null {
  const sorted = sortSessionsByPriority(sessions);
  if (sorted.length === 0) return null;
  const idx = currentId ? sorted.findIndex((s) => s.id === currentId) : -1;
  if (idx === -1) return sorted[0].id;
  const nextIdx = (idx + direction + sorted.length) % sorted.length;
  return sorted[nextIdx].id;
}

export interface WakeupEvaluation {
  delivery_method: DeliveryMethod;
  downgrade_reason?: string;
  should_trip_circuit: boolean;
  trip_reason?: string;
  ascii_trigger?: string;
  hop_count: number;
}

export function sanitizePeerName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9 _#.:-]/g, '').trim();
  return cleaned || 'peer';
}

export function evaluateGuardedWakeup(params: {
  fromSessionId: string;
  fromName: string;
  target: SessionRecord;
  requestedWake: boolean;
  messageId: number;
  threadId: string;
  circuit: CircuitBreakerState;
  existingMessages: readonly BusMessage[];
  nowMs: number;
}): WakeupEvaluation {
  const {
    fromSessionId,
    fromName,
    target,
    requestedWake,
    messageId,
    threadId,
    circuit,
    existingMessages,
    nowMs,
  } = params;

  const threadMessages = existingMessages.filter((m) => m.thread_id === threadId);
  const hopCount = threadMessages.length + 1;

  if (!requestedWake || target.wake_policy === 'notify_only') {
    return {
      delivery_method: 'notify_only',
      downgrade_reason:
        target.wake_policy === 'notify_only'
          ? 'Target wake policy set to notify_only'
          : 'Manual notify-only delivery selected',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  if (fromSessionId === target.id) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Self-wakeup blocked by loop guard',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  if (circuit.open) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Circuit breaker is open',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  // Guardrail 1: Never wake shells, exited panes, or rate-limited agents
  if (target.status === 'exited') {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Target pane has exited',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  if (
    target.agent_type === 'shell' ||
    SHELL_COMMANDS.has(target.pane_current_command.toLowerCase())
  ) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Guardrail 1: Shell wakeup prohibited (RCE protection)',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  if (target.status_reason === 'rate_limited') {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Guardrail 1: Target session is rate-limited',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  // Guardrail 2: tmux copy-mode check
  if (target.pane_in_mode) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Guardrail 2: Target pane is in tmux copy-mode',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  // Guardrail 3: Human input / draft protection
  if (target.has_draft || nowMs - target.last_human_input_at < HUMAN_INPUT_GUARD_MS) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Guardrail 3: Deferred to protect active human input or draft',
      should_trip_circuit: false,
      hop_count: hopCount,
    };
  }

  // Triple circuit breaker limits
  const sessionWakes = circuit.session_wakes_last_min[target.id] ?? 0;
  if (circuit.global_wakes_last_min >= GLOBAL_WAKE_LIMIT) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: 'Circuit breaker tripped: global 20 wakes/min exceeded',
      should_trip_circuit: true,
      trip_reason: 'Global wakeup rate limit (20/min) reached',
      hop_count: hopCount,
    };
  }

  if (sessionWakes >= SESSION_WAKE_LIMIT) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: `Circuit breaker tripped: ${target.name} exceeded 10 wakes/min`,
      should_trip_circuit: true,
      trip_reason: `Session ${target.name} exceeded 10 wakes/min`,
      hop_count: hopCount,
    };
  }

  if (hopCount > MAX_THREAD_HOPS) {
    return {
      delivery_method: 'notify_only',
      downgrade_reason: `Circuit breaker tripped: thread ${threadId} exceeded 12 hops`,
      should_trip_circuit: true,
      trip_reason: `Thread ${threadId} exceeded max 12 hops`,
      hop_count: hopCount,
    };
  }

  // Guardrail 4: Fixed pure-ASCII trigger string only
  const safePeer = sanitizePeerName(fromName);
  const asciiTrigger = `Check agenthub inbox for message #${messageId} from ${safePeer}`;

  return {
    delivery_method: 'woken',
    should_trip_circuit: false,
    ascii_trigger: asciiTrigger,
    hop_count: hopCount,
  };
}

export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '').replace(/\r/g, '');
}

export function extractPreviewLines(rawLines: readonly string[], maxLines = 8): string[] {
  const cleaned = rawLines
    .map((line) => stripAnsi(line).trimEnd())
    .filter((line) => line.trim().length > 0);
  if (cleaned.length <= maxLines) return cleaned;
  return cleaned.slice(cleaned.length - maxLines);
}

export function formatRelativeTime(timestampMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export function shortenWorkdir(workdir: string): string {
  const parts = workdir.split('/').filter(Boolean);
  if (parts.length <= 2) return workdir;
  return `~/${parts.slice(-2).join('/')}`;
}

export function validateSessionInput(
  name: string,
  workdir: string,
  existingNames: readonly string[],
): string | null {
  const trimmedName = name.trim();
  const trimmedDir = workdir.trim();
  if (!trimmedName) return 'Session name is required.';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,31}$/.test(trimmedName)) {
    return 'Use 2-32 characters: letters, numbers, dot, underscore, or hyphen.';
  }
  if (existingNames.some((n) => n.toLowerCase() === trimmedName.toLowerCase())) {
    return `Session "${trimmedName}" already exists.`;
  }
  if (!trimmedDir) return 'Working directory is required.';
  if (!trimmedDir.startsWith('/') && !trimmedDir.startsWith('~/')) {
    return 'Working directory must be an absolute path (/...) or home path (~/...).';
  }
  return null;
}
