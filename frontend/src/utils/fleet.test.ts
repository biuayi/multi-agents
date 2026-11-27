import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGuardedWakeup,
  extractPreviewLines,
  filterSessions,
  getAttentionCount,
  getNextAttentionSessionId,
  sortSessionsByPriority,
  stripAnsi,
  validateSessionInput,
} from './fleet';
import type { BusMessage, CircuitBreakerState, SessionRecord } from '../types/agenthub';

const now = 1_764_212_000_000;

function makeSession(overrides: Partial<SessionRecord>): SessionRecord {
  return {
    id: 'sess-1',
    name: 'claude-main',
    agent_type: 'claude',
    workdir: '~/work/multi-agents',
    tmux_session: 'ah-sess-1',
    status: 'idle',
    status_reason: null,
    unread_done: false,
    unread_msgs: 0,
    wake_policy: 'auto',
    exit_code: null,
    pane_in_mode: false,
    pane_current_command: 'claude',
    has_draft: false,
    last_human_input_at: now - 60_000,
    last_preview: [],
    last_activity_at: now - 10_000,
    created_at: now - 300_000,
    ...overrides,
  };
}

const cleanCircuit: CircuitBreakerState = {
  open: false,
  reason: null,
  tripped_at: null,
  global_wakes_last_min: 1,
  session_wakes_last_min: {},
};

test('sortSessionsByPriority orders waiting_input, unread done, running, idle, exited', () => {
  const sessions = [
    makeSession({ id: 'exited', name: 's-exited', status: 'exited' }),
    makeSession({ id: 'running', name: 's-running', status: 'running' }),
    makeSession({ id: 'done-unread', name: 's-done', status: 'done', unread_done: true }),
    makeSession({
      id: 'wait',
      name: 's-wait',
      status: 'waiting_input',
      status_reason: 'permission',
    }),
    makeSession({ id: 'idle', name: 's-idle', status: 'idle' }),
  ];

  const sorted = sortSessionsByPriority(sessions);
  assert.deepEqual(
    sorted.map((s) => s.id),
    ['wait', 'done-unread', 'running', 'idle', 'exited'],
  );
  assert.equal(getAttentionCount(sessions), 2);
});

test('filterSessions matches by agent type and search query', () => {
  const sessions = [
    makeSession({ id: '1', name: 'claude-auth', agent_type: 'claude', workdir: '~/repo/auth' }),
    makeSession({
      id: '2',
      name: 'codex-pty',
      agent_type: 'codex',
      workdir: '~/repo/pty',
      status: 'waiting_input',
      status_reason: 'rate_limited',
    }),
  ];

  assert.equal(filterSessions(sessions, 'rate', 'all').length, 1);
  assert.equal(filterSessions(sessions, '', 'claude').length, 1);
  assert.equal(filterSessions(sessions, 'missing', 'all').length, 0);
});

test('evaluateGuardedWakeup enforces all 4 guardrails and circuit breaker', () => {
  const shellSession = makeSession({
    id: 'shell-1',
    name: 'wsl-shell',
    agent_type: 'shell',
    pane_current_command: 'bash',
  });
  const shellResult = evaluateGuardedWakeup({
    fromSessionId: 'operator',
    fromName: 'operator',
    target: shellSession,
    requestedWake: true,
    messageId: 42,
    threadId: 'th-1',
    circuit: cleanCircuit,
    existingMessages: [],
    nowMs: now,
  });
  assert.equal(shellResult.delivery_method, 'notify_only');
  assert.match(shellResult.downgrade_reason ?? '', /Shell wakeup prohibited/);

  const rateLimitedSession = makeSession({
    id: 'codex-1',
    name: 'codex-pty',
    agent_type: 'codex',
    status: 'waiting_input',
    status_reason: 'rate_limited',
  });
  const rlResult = evaluateGuardedWakeup({
    fromSessionId: 'claude-1',
    fromName: 'claude-auth',
    target: rateLimitedSession,
    requestedWake: true,
    messageId: 43,
    threadId: 'th-2',
    circuit: cleanCircuit,
    existingMessages: [],
    nowMs: now,
  });
  assert.equal(rlResult.delivery_method, 'notify_only');
  assert.match(rlResult.downgrade_reason ?? '', /rate-limited/);

  const activeHumanSession = makeSession({
    id: 'claude-2',
    name: 'claude-mcp',
    last_human_input_at: now - 3_000,
  });
  const draftResult = evaluateGuardedWakeup({
    fromSessionId: 'claude-1',
    fromName: 'claude-auth',
    target: activeHumanSession,
    requestedWake: true,
    messageId: 44,
    threadId: 'th-3',
    circuit: cleanCircuit,
    existingMessages: [],
    nowMs: now,
  });
  assert.equal(draftResult.delivery_method, 'notify_only');
  assert.match(draftResult.downgrade_reason ?? '', /human input/);

  const readyTarget = makeSession({ id: 'claude-3', name: 'claude-ready' });
  const wokenResult = evaluateGuardedWakeup({
    fromSessionId: 'agy-1',
    fromName: 'agy;rm -rf /',
    target: readyTarget,
    requestedWake: true,
    messageId: 99,
    threadId: 'th-4',
    circuit: cleanCircuit,
    existingMessages: [],
    nowMs: now,
  });
  assert.equal(wokenResult.delivery_method, 'woken');
  assert.equal(wokenResult.ascii_trigger, 'Check agenthub inbox for message #99 from agyrm -rf');

  const twelveMessages: BusMessage[] = Array.from({ length: 12 }, (_, idx) => ({
    id: idx + 1,
    thread_id: 'th-loop',
    from_session_id: 'a',
    from_name: 'a',
    to_session_id: 'b',
    to_name: 'b',
    body: 'ping',
    status: 'delivered',
    delivery_method: 'woken',
    hop_count: idx + 1,
    created_at: now - 1000,
  }));
  const tripResult = evaluateGuardedWakeup({
    fromSessionId: 'a',
    fromName: 'a',
    target: readyTarget,
    requestedWake: true,
    messageId: 100,
    threadId: 'th-loop',
    circuit: cleanCircuit,
    existingMessages: twelveMessages,
    nowMs: now,
  });
  assert.equal(tripResult.delivery_method, 'notify_only');
  assert.equal(tripResult.should_trip_circuit, true);
});

test('stripAnsi and extractPreviewLines return clean bounded tail lines', () => {
  const raw = [
    '\x1b[32mPASS\x1b[0m line 1',
    '',
    '\x1b[1;33mWARN\x1b[0m line 2',
    'line 3',
    'line 4',
  ];
  assert.equal(stripAnsi(raw[0]), 'PASS line 1');
  assert.deepEqual(extractPreviewLines(raw, 2), ['line 3', 'line 4']);
});

test('validateSessionInput enforces whitelist naming and paths', () => {
  assert.match(validateSessionInput('', '~/work', []) ?? '', /required/);
  assert.match(validateSessionInput('bad name!', '~/work', []) ?? '', /2-32/);
  assert.match(validateSessionInput('claude-auth', '~/work', ['claude-auth']) ?? '', /already exists/);
  assert.match(validateSessionInput('codex-2', 'relative/path', []) ?? '', /absolute path/);
  assert.equal(validateSessionInput('codex-2', '~/work/repo', ['claude-auth']), null);
});

test('getNextAttentionSessionId cycles through priority list cleanly', () => {
  const sessions = [
    makeSession({ id: 'a', status: 'waiting_input' }),
    makeSession({ id: 'b', status: 'running' }),
  ];
  assert.equal(getNextAttentionSessionId(sessions, 'a', 1), 'b');
  assert.equal(getNextAttentionSessionId(sessions, 'b', 1), 'a');
  assert.equal(getNextAttentionSessionId(sessions, 'a', -1), 'b');
});
