import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from '../components/TopBar';
import { FleetSidebar } from '../components/fleet/FleetSidebar';
import { TerminalFocusView } from '../components/terminal/TerminalFocusView';
import { GridPeekView } from '../components/grid/GridPeekView';
import { MessageBusDrawer } from '../components/bus/MessageBusDrawer';
import { GoogleDriveView } from '../components/drive/GoogleDriveView';
import {
  HookConfigModal,
  NewSessionModal,
  ShortcutsModal,
} from '../components/modals/ConsoleModals';
import { LoginView } from '../components/auth/LoginView';
import { createInitialSeed, getCommandReply } from '../services/daemonSimulator';
import type {
  AgentType,
  BusMessage,
  CircuitBreakerState,
  CreateSessionInput,
  MouseMode,
  SessionRecord,
  ViewMode,
} from '../types/agenthub';
import {
  evaluateGuardedWakeup,
  extractPreviewLines,
  getAttentionCount,
  getNextAttentionSessionId,
  sortSessionsByPriority,
} from '../utils/fleet';

const LIVE_TICK_LINES = [
  '--- PASS: TestCircuitBreaker_ThreadHopLimit12 (0.05s)',
  '=== RUN   TestBus_ReadInboxDeduplicatesQueuedWakeup',
  '--- PASS: TestBus_ReadInboxDeduplicatesQueuedWakeup (0.03s)',
  '=== RUN   TestWaitForStatus_EventHubZeroPolling',
  '--- PASS: TestWaitForStatus_EventHubZeroPolling (0.04s)',
  'PASS ok  github.com/biuayi/multi-agents/backend/internal/bus 0.28s',
];

export function App() {
  const initialRef = useRef<ReturnType<typeof createInitialSeed> | null>(null);
  if (!initialRef.current) {
    initialRef.current = createInitialSeed(Date.now());
  }

  const [authenticated, setAuthenticated] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [viewMode, setViewMode] = useState<ViewMode>('focus');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [busOpen, setBusOpen] = useState(true);
  const [mouseMode, setMouseMode] = useState<MouseMode>('scroll');
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);

  const [sessions, setSessions] = useState<SessionRecord[]>(() => initialRef.current!.sessions);
  const [messages, setMessages] = useState<BusMessage[]>(() => initialRef.current!.messages);
  const [transcripts, setTranscripts] = useState<Record<string, string[]>>(
    () => initialRef.current!.transcripts,
  );
  const [circuit, setCircuit] = useState<CircuitBreakerState>(() => initialRef.current!.circuit);

  const [activeSessionId, setActiveSessionId] = useState<string | null>('sess-claude-auth');
  const [composeTargetId, setComposeTargetId] = useState<string>('sess-claude-mcp');
  const [searchQuery, setSearchQuery] = useState('');
  const [agentFilter, setAgentFilter] = useState<AgentType | 'all'>('all');

  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [hookModalTab, setHookModalTab] = useState<'claude' | 'agy' | 'mcp' | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const liveTickIndexRef = useRef(0);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Subtle live clock & simulated streaming ticks for the running session
  useEffect(() => {
    const timer = window.setInterval(() => {
      const ts = Date.now();
      setNowMs(ts);

      const idx = liveTickIndexRef.current;
      if (idx < LIVE_TICK_LINES.length) {
        const nextLine = LIVE_TICK_LINES[idx];
        liveTickIndexRef.current = idx + 1;
        const finished = liveTickIndexRef.current === LIVE_TICK_LINES.length;

        setTranscripts((prev) => {
          const current = prev['sess-opencode-bus'] ?? [];
          return { ...prev, 'sess-opencode-bus': [...current, nextLine] };
        });

        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== 'sess-opencode-bus' || s.status !== 'running') return s;
            return {
              ...s,
              status: finished ? 'done' : 'running',
              unread_done: finished ? true : s.unread_done,
              last_activity_at: ts,
              last_preview: extractPreviewLines([...s.last_preview, nextLine], 8),
            };
          }),
        );
      }
    }, 5000);

    return () => window.clearInterval(timer);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3200);
  }, []);

  const sortedSessions = useMemo(() => sortSessionsByPriority(sessions), [sessions]);
  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );
  const attentionCount = useMemo(() => getAttentionCount(sessions), [sessions]);
  const unreadBusCount = useMemo(
    () => messages.filter((m) => m.status !== 'acked').length,
    [messages],
  );

  const handleSelectSession = useCallback((id: string) => {
    setActiveSessionId(id);
    setViewMode('focus');
    setSessions((prev) =>
      prev.map((s) => (s.id === id && s.unread_done ? { ...s, unread_done: false } : s)),
    );
  }, []);

  const handleMessageFromGrid = useCallback((id: string) => {
    setComposeTargetId(id);
    setBusOpen(true);
  }, []);

  const handleHumanInput = useCallback((sessionId: string) => {
    const ts = Date.now();
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, last_human_input_at: ts } : s)),
    );
  }, []);

  const handleTerminalCommand = useCallback(
    (sessionId: string, command: string) => {
      const target = sessions.find((s) => s.id === sessionId);
      if (!target) return;
      const ts = Date.now();
      const reply = getCommandReply(target, command, sessions);
      const nextPrompt =
        reply.nextStatus === 'exited' ? [] : [`${target.agent_type}> `];
      const appended = [command, ...reply.lines, ...nextPrompt];

      setTranscripts((prev) => ({
        ...prev,
        [sessionId]: [...(prev[sessionId] ?? []), ...appended],
      }));

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          return {
            ...s,
            status: reply.nextStatus ?? s.status,
            status_reason: reply.nextReason !== undefined ? reply.nextReason : s.status_reason,
            exit_code: reply.exitCode !== undefined ? reply.exitCode : s.exit_code,
            last_activity_at: ts,
            last_human_input_at: ts,
            last_preview: extractPreviewLines([...s.last_preview, ...reply.lines], 8),
          };
        }),
      );
    },
    [sessions],
  );

  const handleApprovePermission = useCallback(
    (sessionId: string) => {
      handleTerminalCommand(sessionId, 'y');
      showToast('Permission approved — running verification command.');
    },
    [handleTerminalCommand, showToast],
  );

  const handleRestartSession = useCallback(
    (sessionId: string) => {
      const ts = Date.now();
      const target = sessions.find((s) => s.id === sessionId);
      if (!target) return;

      const bootLines = [
        `\x1b[38;5;245m[tmux -L agenthub] restarted pane @agenthub_id=${sessionId}\x1b[0m`,
        `${target.agent_type} ready in ${target.workdir}`,
        `${target.agent_type}> `,
      ];

      setTranscripts((prev) => ({
        ...prev,
        [sessionId]: [...(prev[sessionId] ?? []), ...bootLines],
      }));

      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                status: 'idle',
                status_reason: null,
                exit_code: null,
                unread_done: false,
                last_activity_at: ts,
                last_preview: extractPreviewLines(bootLines, 8),
              }
            : s,
        ),
      );
      showToast(`Restarted ${target.name}.`);
    },
    [sessions, showToast],
  );

  const handleKillSession = useCallback(
    (sessionId: string) => {
      const target = sessions.find((s) => s.id === sessionId);
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== sessionId);
        if (activeSessionId === sessionId) {
          const next = sortSessionsByPriority(remaining)[0]?.id ?? null;
          setActiveSessionId(next);
        }
        return remaining;
      });
      if (target) {
        showToast(`Removed session ${target.name}.`);
      }
    },
    [sessions, activeSessionId, showToast],
  );

  const handleCreateSession = useCallback(
    (input: CreateSessionInput) => {
      const ts = Date.now();
      const id = `sess-${input.name.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-${ts % 10000}`;
      const bootLines = [
        `\x1b[38;5;245m[tmux -L agenthub -f /dev/null] spawned @agenthub_id=${id}\x1b[0m`,
        `Starting ${input.agent_type} in ${input.workdir}...`,
        `${input.agent_type}> `,
      ];
      const newSession: SessionRecord = {
        id,
        name: input.name,
        agent_type: input.agent_type,
        workdir: input.workdir,
        tmux_session: `ah-${input.name}`,
        status: 'idle',
        status_reason: null,
        unread_done: false,
        unread_msgs: 0,
        wake_policy: input.wake_policy,
        exit_code: null,
        pane_in_mode: false,
        pane_current_command: input.agent_type === 'shell' ? 'bash' : input.agent_type,
        has_draft: false,
        last_human_input_at: ts - 60_000,
        last_preview: extractPreviewLines(bootLines, 8),
        last_activity_at: ts,
        created_at: ts,
      };

      setSessions((prev) => [newSession, ...prev]);
      setTranscripts((prev) => ({ ...prev, [id]: bootLines }));
      setActiveSessionId(id);
      setViewMode('focus');
      setNewSessionOpen(false);
      showToast(`Launched ${input.name} (${input.agent_type}).`);
    },
    [showToast],
  );

  const handleSendMessage = useCallback(
    (params: {
      fromSessionId: string;
      toSessionId: string;
      body: string;
      wake: boolean;
      threadId?: string;
    }) => {
      const target = sessions.find((s) => s.id === params.toSessionId);
      if (!target) return;
      const sender = sessions.find((s) => s.id === params.fromSessionId);
      const fromName = sender ? sender.name : 'operator';
      const ts = Date.now();
      const nextId = (messages[0]?.id ?? 100) + 1;
      const threadId = params.threadId ?? `th-${nextId}`;

      const evaluation = evaluateGuardedWakeup({
        fromSessionId: params.fromSessionId,
        fromName,
        target,
        requestedWake: params.wake,
        messageId: nextId,
        threadId,
        circuit,
        existingMessages: messages,
        nowMs: ts,
      });

      const newMessage: BusMessage = {
        id: nextId,
        thread_id: threadId,
        from_session_id: params.fromSessionId,
        from_name: fromName,
        to_session_id: target.id,
        to_name: target.name,
        body: params.body,
        status: evaluation.delivery_method === 'woken' ? 'delivered' : 'queued',
        delivery_method: evaluation.delivery_method,
        downgrade_reason: evaluation.downgrade_reason,
        hop_count: evaluation.hop_count,
        created_at: ts,
      };

      setMessages((prev) => [newMessage, ...prev]);

      if (evaluation.should_trip_circuit) {
        setCircuit((prev) => ({
          ...prev,
          open: true,
          reason: evaluation.trip_reason ?? 'Rate limit exceeded',
          tripped_at: ts,
        }));
      } else if (evaluation.delivery_method === 'woken') {
        setCircuit((prev) => ({
          ...prev,
          global_wakes_last_min: prev.global_wakes_last_min + 1,
          session_wakes_last_min: {
            ...prev.session_wakes_last_min,
            [target.id]: (prev.session_wakes_last_min[target.id] ?? 0) + 1,
          },
        }));
      }

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== target.id) return s;
          const nextPreview =
            evaluation.delivery_method === 'woken' && evaluation.ascii_trigger
              ? extractPreviewLines([...s.last_preview, `[wake] ${evaluation.ascii_trigger}`], 8)
              : s.last_preview;
          return {
            ...s,
            unread_msgs: s.unread_msgs + 1,
            last_activity_at: ts,
            last_preview: nextPreview,
          };
        }),
      );

      if (evaluation.delivery_method === 'woken' && evaluation.ascii_trigger) {
        const wakeLine = `\x1b[36m[agenthub wake]\x1b[0m ${evaluation.ascii_trigger}`;
        setTranscripts((prev) => ({
          ...prev,
          [target.id]: [...(prev[target.id] ?? []), wakeLine],
        }));
        showToast(`Woke ${target.name} with ASCII trigger #${nextId}.`);
      } else {
        showToast(
          evaluation.downgrade_reason
            ? `Queued as notify_only — ${evaluation.downgrade_reason}`
            : `Queued message #${nextId} for ${target.name}.`,
        );
      }
    },
    [sessions, messages, circuit, showToast],
  );

  const handleAckMessage = useCallback((messageId: number) => {
    const ts = Date.now();
    const targetMsg = messages.find((m) => m.id === messageId);
    if (!targetMsg || targetMsg.status === 'acked') return;

    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, status: 'acked', delivery_method: 'read', acked_at: ts } : m,
      ),
    );
    setSessions((prev) =>
      prev.map((s) =>
        s.id === targetMsg.to_session_id
          ? { ...s, unread_msgs: Math.max(0, s.unread_msgs - 1) }
          : s,
      ),
    );
  }, [messages]);

  const handleResetCircuit = useCallback(() => {
    setCircuit({
      open: false,
      reason: null,
      tripped_at: null,
      global_wakes_last_min: 0,
      session_wakes_last_min: {},
    });
    showToast('Circuit breaker reset.');
  }, [showToast]);

  const handleToggleNotifications = useCallback(() => {
    if (!notificationsEnabled && typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        void Notification.requestPermission();
      }
    }
    setNotificationsEnabled((prev) => {
      const next = !prev;
      showToast(next ? 'Desktop notifications enabled.' : 'Desktop notifications muted.');
      return next;
    });
  }, [notificationsEnabled, showToast]);

  // Global keyboard shortcuts (ignored when typing inside inputs, textareas, selects, or xterm)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!authenticated) return;
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.xterm') !== null);

      if (e.key === 'Escape') {
        setNewSessionOpen(false);
        setHookModalTab(null);
        setShortcutsOpen(false);
        return;
      }

      if (e.altKey && e.key >= '1' && e.key <= '9') {
        const index = Number(e.key) - 1;
        if (sortedSessions[index]) {
          e.preventDefault();
          handleSelectSession(sortedSessions[index].id);
        }
        return;
      }

      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        setViewMode((prev) => (prev === 'focus' ? 'grid' : 'focus'));
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        setBusOpen((prev) => !prev);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setNewSessionOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setSidebarOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        const nextId = getNextAttentionSessionId(sessions, activeSessionId, 1);
        if (nextId) handleSelectSession(nextId);
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        const prevId = getNextAttentionSessionId(sessions, activeSessionId, -1);
        if (prevId) handleSelectSession(prevId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticated, sortedSessions, sessions, activeSessionId, handleSelectSession]);

  if (!authenticated) {
    return <LoginView onAuthenticated={() => setAuthenticated(true)} />;
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100">
      <TopBar
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        activeSession={activeSession}
        totalSessions={sessions.length}
        attentionCount={attentionCount}
        unreadBusCount={unreadBusCount}
        busOpen={busOpen}
        onToggleBus={() => setBusOpen((prev) => !prev)}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        notificationsEnabled={notificationsEnabled}
        onToggleNotifications={handleToggleNotifications}
        onOpenNewSession={() => setNewSessionOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onLockConsole={() => setAuthenticated(false)}
        wsConnected={true}
      />

      <div className="flex-1 flex min-h-0 min-w-0">
        {sidebarOpen && (
          <FleetSidebar
            sessions={sessions}
            activeSessionId={activeSessionId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            agentFilter={agentFilter}
            onAgentFilterChange={setAgentFilter}
            onSelectSession={handleSelectSession}
            searchInputRef={searchInputRef}
            nowMs={nowMs}
          />
        )}

        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          {viewMode === 'focus' ? (
            <TerminalFocusView
              session={activeSession}
              transcriptLines={activeSession ? transcripts[activeSession.id] ?? [] : []}
              theme={theme}
              mouseMode={mouseMode}
              onMouseModeChange={setMouseMode}
              onTerminalCommand={handleTerminalCommand}
              onHumanInput={handleHumanInput}
              onApprovePermission={handleApprovePermission}
              onRestartSession={handleRestartSession}
              onKillSession={handleKillSession}
              onOpenHookConfig={(adapter) => setHookModalTab(adapter)}
            />
          ) : viewMode === 'grid' ? (
            <GridPeekView
              sessions={sessions}
              activeSessionId={activeSessionId}
              onFocusSession={handleSelectSession}
              onMessageSession={handleMessageFromGrid}
              onRestartSession={handleRestartSession}
              nowMs={nowMs}
            />
          ) : (
            <GoogleDriveView
              activeSession={activeSession}
              activeTranscript={activeSession ? transcripts[activeSession.id] ?? [] : []}
              onNotify={showToast}
            />
          )}
        </main>

        {busOpen && (
          <MessageBusDrawer
            sessions={sessions}
            activeSessionId={activeSessionId}
            messages={messages}
            circuit={circuit}
            composeTargetId={composeTargetId}
            onComposeTargetChange={setComposeTargetId}
            onSendMessage={handleSendMessage}
            onAckMessage={handleAckMessage}
            onResetCircuit={handleResetCircuit}
            onClose={() => setBusOpen(false)}
            nowMs={nowMs}
          />
        )}
      </div>

      {/* Transient Feedback Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-md bg-slate-900 dark:bg-[#192130] text-slate-100 border border-slate-700 dark:border-[#2C374D] text-xs font-medium shadow-lg"
        >
          {toast}
        </div>
      )}

      {newSessionOpen && (
        <NewSessionModal
          existingNames={sessions.map((s) => s.name)}
          onClose={() => setNewSessionOpen(false)}
          onCreate={handleCreateSession}
        />
      )}

      {hookModalTab && (
        <HookConfigModal initialTab={hookModalTab} onClose={() => setHookModalTab(null)} />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}
