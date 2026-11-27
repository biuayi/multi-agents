import type {
  AgentType,
  BusMessage,
  CircuitBreakerState,
  SessionRecord,
} from '../types/agenthub';

export const HOOK_CONFIG_TEMPLATES: Record<'claude' | 'agy' | 'mcp', { title: string; pathHint: string; content: string }> = {
  claude: {
    title: 'Claude Code Hooks',
    pathHint: '~/.claude/settings.json',
    content: JSON.stringify(
      {
        hooks: {
          UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'agenthub hook claude UserPromptSubmit' }] }],
          PreToolUse: [{ hooks: [{ type: 'command', command: 'agenthub hook claude PreToolUse' }] }],
          Notification: [{ hooks: [{ type: 'command', command: 'agenthub hook claude Notification' }] }],
          Stop: [{ hooks: [{ type: 'command', command: 'agenthub hook claude Stop' }] }],
        },
      },
      null,
      2,
    ),
  },
  agy: {
    title: 'agy Hooks',
    pathHint: '~/.gemini/antigravity-cli/settings.json',
    content: JSON.stringify(
      {
        hooks: {
          SessionStart: [{ command: 'agenthub hook agy SessionStart' }],
          PreInvocation: [{ command: 'agenthub hook agy PreInvocation' }],
          PreToolUse: [{ command: 'agenthub hook agy PreToolUse' }],
          Stop: [{ command: 'agenthub hook agy Stop' }],
        },
      },
      null,
      2,
    ),
  },
  mcp: {
    title: 'MCP Stdio Bridge',
    pathHint: 'mcp/templates/mcp-stdio.json',
    content: JSON.stringify(
      {
        mcpServers: {
          agenthub: {
            command: 'agenthub',
            args: ['mcp-stdio'],
          },
        },
      },
      null,
      2,
    ),
  },
};

export function createInitialSeed(nowMs: number): {
  sessions: SessionRecord[];
  messages: BusMessage[];
  transcripts: Record<string, string[]>;
  circuit: CircuitBreakerState;
} {
  const transcripts: Record<string, string[]> = {
    'sess-claude-auth': [
      '\x1b[38;5;245m[tmux -L agenthub] attached @agenthub_id=sess-claude-auth\x1b[0m',
      '\x1b[1;36mclaude\x1b[0m ~/work/multi-agents/backend',
      'Inspecting Host/Origin middleware and 30s single-use nonce exchange...',
      '  \x1b[32m✓\x1b[0m Added Host exact-match check (127.0.0.1:18420 / localhost:18420)',
      '  \x1b[32m✓\x1b[0m Enforced Referrer-Policy: no-referrer & Cache-Control: no-store',
      '  \x1b[32m✓\x1b[0m Verified UDS 0700/0600 permissions & stale socket probe',
      '',
      '\x1b[1;33mPermission required:\x1b[0m Run command `go test -v -race ./internal/server/...`',
      'Allow once [y] / Always allow [a] / Deny [n]: ',
    ],
    'sess-codex-pty': [
      '\x1b[38;5;245m[tmux -L agenthub] attached @agenthub_id=sess-codex-pty\x1b[0m',
      '\x1b[1;35mcodex\x1b[0m ~/work/multi-agents/backend/internal/ptybridge',
      'Analyzing creack/pty WebSocket backpressure queue and SIGTERM/SIGKILL teardown...',
      '  \x1b[32m✓\x1b[0m Implemented 30s Ping/Pong heartbeat and bounded 256KB ring buffer',
      '  \x1b[32m✓\x1b[0m Verified multi-byte UTF-8 Uint8Array framing test',
      '',
      '\x1b[1;33mHTTP 429 rate limit reached:\x1b[0m Usage limit exceeded for current window.',
      'Retrying automatically in 42s — AgentHub paused auto-wakeup for this pane.',
    ],
    'sess-agy-ui': [
      '\x1b[38;5;245m[tmux -L agenthub] attached @agenthub_id=sess-agy-ui\x1b[0m',
      '\x1b[1;34magy\x1b[0m ~/work/multi-agents/frontend',
      'Building Focus xterm.js + Grid Peek dual-view console...',
      '  \x1b[32m✓\x1b[0m Priority fleet triage sidebar wired to /ws/events snapshot',
      '  \x1b[32m✓\x1b[0m Grid Peek 8-line ANSI-stripped preview cards synced',
      '  \x1b[32m✓\x1b[0m Sent completion summary to claude-auth via `agenthub send`',
      '\x1b[32m[Stop hook]\x1b[0m Task completed cleanly. Ready for review.',
      'agy> ',
    ],
    'sess-opencode-bus': [
      '\x1b[38;5;245m[tmux -L agenthub] attached @agenthub_id=sess-opencode-bus\x1b[0m',
      '\x1b[1;32mopencode\x1b[0m ~/work/multi-agents/backend/internal/bus',
      'Running race detector on guarded wakeup engine & triple circuit breaker...',
      '=== RUN   TestWakeGuardrail_ForbidShellAndRateLimited',
      '--- PASS: TestWakeGuardrail_ForbidShellAndRateLimited (0.04s)',
      '=== RUN   TestWakeGuardrail_DeferOnHumanDraft',
      '--- PASS: TestWakeGuardrail_DeferOnHumanDraft (0.06s)',
      '=== RUN   TestCircuitBreaker_ThreadHopLimit12',
    ],
    'sess-claude-mcp': [
      '\x1b[38;5;245m[tmux -L agenthub] attached @agenthub_id=sess-claude-mcp\x1b[0m',
      '\x1b[1;36mclaude\x1b[0m ~/work/multi-agents/mcp/server',
      'MCP stdio bridge registered 7 tools over UDS ~/.local/state/agenthub/daemon.sock:',
      '  list_peers · send_message · read_inbox · ack_message',
      '  wait_for_reply · wait_for_status · peek_peer',
      'All explicit session-override concurrency tests passed.',
      'claude> ',
    ],
    'sess-wsl-shell': [
      '\x1b[38;5;245m[tmux -L agenthub] attached @agenthub_id=sess-wsl-shell (remain-on-exit on)\x1b[0m',
      '$ make build-embed && ls -lh ./bin/agenthub',
      'vite v6 built frontend assets -> backend/internal/server/webdist (184 KB gzip)',
      '-rwxr-xr-x 1 dev dev 16.4M Nov 26 19:02 ./bin/agenthub',
      '$ exit 0',
      '\x1b[38;5;245mPane is dead (status 0, Thu Nov 26 19:02:14 2026)\x1b[0m',
    ],
  };

  const sessions: SessionRecord[] = [
    {
      id: 'sess-claude-auth',
      name: 'claude-auth',
      agent_type: 'claude',
      workdir: '~/work/multi-agents/backend',
      tmux_session: 'ah-claude-auth',
      status: 'waiting_input',
      status_reason: 'permission',
      unread_done: false,
      unread_msgs: 1,
      wake_policy: 'auto',
      exit_code: null,
      pane_in_mode: false,
      pane_current_command: 'claude',
      has_draft: false,
      last_human_input_at: nowMs - 45_000,
      last_preview: [
        '✓ Added Host exact-match check (127.0.0.1:18420 / localhost:18420)',
        '✓ Enforced Referrer-Policy: no-referrer & Cache-Control: no-store',
        '✓ Verified UDS 0700/0600 permissions & stale socket probe',
        'Permission required: Run command `go test -v -race ./internal/server/...`',
        'Allow once [y] / Always allow [a] / Deny [n]:',
      ],
      last_activity_at: nowMs - 14_000,
      created_at: nowMs - 1_800_000,
    },
    {
      id: 'sess-codex-pty',
      name: 'codex-pty',
      agent_type: 'codex',
      workdir: '~/work/multi-agents/backend/internal/ptybridge',
      tmux_session: 'ah-codex-pty',
      status: 'waiting_input',
      status_reason: 'rate_limited',
      unread_done: false,
      unread_msgs: 0,
      wake_policy: 'auto',
      exit_code: null,
      pane_in_mode: false,
      pane_current_command: 'codex',
      has_draft: false,
      last_human_input_at: nowMs - 90_000,
      last_preview: [
        '✓ Implemented 30s Ping/Pong heartbeat and bounded 256KB ring buffer',
        '✓ Verified multi-byte UTF-8 Uint8Array framing test',
        'HTTP 429 rate limit reached: Usage limit exceeded for current window.',
        'Retrying automatically in 42s — AgentHub paused auto-wakeup for this pane.',
      ],
      last_activity_at: nowMs - 28_000,
      created_at: nowMs - 2_400_000,
    },
    {
      id: 'sess-agy-ui',
      name: 'agy-ui',
      agent_type: 'agy',
      workdir: '~/work/multi-agents/frontend',
      tmux_session: 'ah-agy-ui',
      status: 'done',
      status_reason: null,
      unread_done: true,
      unread_msgs: 0,
      wake_policy: 'auto',
      exit_code: null,
      pane_in_mode: false,
      pane_current_command: 'agy',
      has_draft: false,
      last_human_input_at: nowMs - 120_000,
      last_preview: [
        '✓ Priority fleet triage sidebar wired to /ws/events snapshot',
        '✓ Grid Peek 8-line ANSI-stripped preview cards synced',
        '✓ Sent completion summary to claude-auth via `agenthub send`',
        '[Stop hook] Task completed cleanly. Ready for review.',
      ],
      last_activity_at: nowMs - 42_000,
      created_at: nowMs - 1_500_000,
    },
    {
      id: 'sess-opencode-bus',
      name: 'opencode-bus',
      agent_type: 'opencode',
      workdir: '~/work/multi-agents/backend/internal/bus',
      tmux_session: 'ah-opencode-bus',
      status: 'running',
      status_reason: null,
      unread_done: false,
      unread_msgs: 1,
      wake_policy: 'auto',
      exit_code: null,
      pane_in_mode: false,
      pane_current_command: 'opencode',
      has_draft: false,
      last_human_input_at: nowMs - 180_000,
      last_preview: [
        '=== RUN   TestWakeGuardrail_ForbidShellAndRateLimited',
        '--- PASS: TestWakeGuardrail_ForbidShellAndRateLimited (0.04s)',
        '=== RUN   TestWakeGuardrail_DeferOnHumanDraft',
        '--- PASS: TestWakeGuardrail_DeferOnHumanDraft (0.06s)',
        '=== RUN   TestCircuitBreaker_ThreadHopLimit12',
      ],
      last_activity_at: nowMs - 3_000,
      created_at: nowMs - 1_200_000,
    },
    {
      id: 'sess-claude-mcp',
      name: 'claude-mcp',
      agent_type: 'claude',
      workdir: '~/work/multi-agents/mcp/server',
      tmux_session: 'ah-claude-mcp',
      status: 'idle',
      status_reason: null,
      unread_done: false,
      unread_msgs: 0,
      wake_policy: 'auto',
      exit_code: null,
      pane_in_mode: false,
      pane_current_command: 'claude',
      has_draft: false,
      last_human_input_at: nowMs - 300_000,
      last_preview: [
        'MCP stdio bridge registered 7 tools over UDS daemon.sock:',
        'list_peers · send_message · read_inbox · ack_message',
        'wait_for_reply · wait_for_status · peek_peer',
        'All explicit session-override concurrency tests passed.',
      ],
      last_activity_at: nowMs - 240_000,
      created_at: nowMs - 3_100_000,
    },
    {
      id: 'sess-wsl-shell',
      name: 'wsl-shell',
      agent_type: 'shell',
      workdir: '~/work/multi-agents',
      tmux_session: 'ah-wsl-shell',
      status: 'exited',
      status_reason: null,
      unread_done: false,
      unread_msgs: 0,
      wake_policy: 'notify_only',
      exit_code: 0,
      pane_in_mode: false,
      pane_current_command: 'bash',
      has_draft: false,
      last_human_input_at: nowMs - 400_000,
      last_preview: [
        '$ make build-embed && ls -lh ./bin/agenthub',
        'vite v6 built frontend assets -> backend/internal/server/webdist',
        '-rwxr-xr-x 1 dev dev 16.4M Nov 26 19:02 ./bin/agenthub',
        'Pane is dead (status 0)',
      ],
      last_activity_at: nowMs - 310_000,
      created_at: nowMs - 3_600_000,
    },
  ];

  const messages: BusMessage[] = [
    {
      id: 104,
      thread_id: 'th-ui-sync',
      from_session_id: 'sess-agy-ui',
      from_name: 'agy-ui',
      to_session_id: 'sess-claude-auth',
      to_name: 'claude-auth',
      body: 'Frontend `/ws/events` reconnect snapshot sync is ready. Confirming `/auth/exchange?code=<nonce>` returns 302 with HttpOnly SameSite=Strict cookie.',
      status: 'delivered',
      delivery_method: 'woken',
      hop_count: 2,
      created_at: nowMs - 45_000,
    },
    {
      id: 103,
      thread_id: 'th-bus-verify',
      from_session_id: 'sess-claude-mcp',
      from_name: 'claude-mcp',
      to_session_id: 'sess-opencode-bus',
      to_name: 'opencode-bus',
      body: 'Verified `wait_for_status` and `peek_peer` UDS handlers. Ready for your 12-hop circuit breaker test.',
      status: 'delivered',
      delivery_method: 'woken',
      hop_count: 3,
      created_at: nowMs - 110_000,
    },
    {
      id: 102,
      thread_id: 'th-pty-utf8',
      from_session_id: 'sess-claude-auth',
      from_name: 'claude-auth',
      to_session_id: 'sess-codex-pty',
      to_name: 'codex-pty',
      body: 'Please verify binary frame backpressure when terminal outputs 50K lines rapidly.',
      status: 'queued',
      delivery_method: 'notify_only',
      downgrade_reason: 'Guardrail 1: Target session is rate-limited',
      hop_count: 1,
      created_at: nowMs - 180_000,
    },
    {
      id: 101,
      thread_id: 'th-ui-sync',
      from_session_id: 'sess-claude-auth',
      from_name: 'claude-auth',
      to_session_id: 'sess-agy-ui',
      to_name: 'agy-ui',
      body: 'Updated `/api/v1/sessions` payload with `status_reason` (`permission` | `rate_limited`) and `last_preview` 8-line array.',
      status: 'acked',
      delivery_method: 'read',
      hop_count: 1,
      created_at: nowMs - 420_000,
      acked_at: nowMs - 390_000,
    },
  ];

  const circuit: CircuitBreakerState = {
    open: false,
    reason: null,
    tripped_at: null,
    global_wakes_last_min: 3,
    session_wakes_last_min: {
      'sess-claude-auth': 1,
      'sess-opencode-bus': 1,
      'sess-agy-ui': 1,
    },
  };

  return { sessions, messages, transcripts, circuit };
}

export function getAgentDisplayName(type: AgentType): string {
  switch (type) {
    case 'claude':
      return 'Claude Code';
    case 'codex':
      return 'Codex CLI';
    case 'opencode':
      return 'OpenCode';
    case 'agy':
      return 'agy';
    case 'shell':
      return 'Shell';
  }
}

export function getCommandReply(
  session: SessionRecord,
  command: string,
  allSessions: readonly SessionRecord[],
): {
  lines: string[];
  nextStatus?: SessionRecord['status'];
  nextReason?: SessionRecord['status_reason'];
  exitCode?: number | null;
} {
  const trimmed = command.trim();
  if (!trimmed) {
    return { lines: [] };
  }

  if (
    session.status === 'waiting_input' &&
    session.status_reason === 'permission' &&
    /^(y|yes|a|always|approve)$/i.test(trimmed)
  ) {
    return {
      lines: [
        '\x1b[32m✓ Approved.\x1b[0m Running `go test -v -race ./internal/server/...`',
        '=== RUN   TestHostAndOriginValidation',
        '--- PASS: TestHostAndOriginValidation (0.02s)',
        '=== RUN   TestSingleUseNonceExchange',
        '--- PASS: TestSingleUseNonceExchange (0.03s)',
        '\x1b[32mPASS\x1b[0m ok  github.com/biuayi/multi-agents/backend/internal/server 0.14s',
      ],
      nextStatus: 'done',
      nextReason: null,
    };
  }

  if (trimmed === 'agenthub peers' || trimmed === 'peers') {
    const header = '\x1b[1mNAME            TYPE      STATUS         UNREAD  WORKDIR\x1b[0m';
    const rows = allSessions.map(
      (s) =>
        `${s.name.padEnd(15)} ${s.agent_type.padEnd(9)} ${s.status.padEnd(14)} ${String(s.unread_msgs).padEnd(7)} ${s.workdir}`,
    );
    return { lines: [header, ...rows] };
  }

  if (trimmed === 'help') {
    return {
      lines: [
        'Available interactive commands in preview terminal:',
        '  y / approve     Approve pending permission prompt',
        '  agenthub peers  List all active sessions across tmux -L agenthub',
        '  status          Inspect current session state & guardrails',
        '  exit            Exit pane cleanly (triggers remain-on-exit bar)',
        '  clear           Clear terminal viewport',
      ],
    };
  }

  if (trimmed === 'status') {
    return {
      lines: [
        `Session: ${session.name} (${session.id})`,
        `Adapter: ${session.agent_type} · Wake policy: ${session.wake_policy} · Mode: ${session.pane_in_mode ? 'copy-mode' : 'live'}`,
        `Workdir: ${session.workdir}`,
      ],
    };
  }

  if (trimmed === 'exit') {
    return {
      lines: ['\x1b[38;5;245mPane is dead (status 0)\x1b[0m'],
      nextStatus: 'exited',
      nextReason: null,
      exitCode: 0,
    };
  }

  return {
    lines: [
      `\x1b[38;5;245m[${session.agent_type}]\x1b[0m Executed: ${trimmed}`,
      '\x1b[32m✓\x1b[0m Completed (0.08s)',
    ],
    nextStatus: 'idle',
    nextReason: null,
  };
}
