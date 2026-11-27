import { useEffect, useRef } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import {
  CheckCircle2,
  Code2,
  MousePointerClick,
  RotateCcw,
  ScrollText,
  Trash2,
} from 'lucide-react';
import type { MouseMode, SessionRecord } from '../../types/agenthub';
import { getStatusLabel } from '../../utils/fleet';

interface TerminalFocusViewProps {
  session: SessionRecord | null;
  transcriptLines: readonly string[];
  theme: 'dark' | 'light';
  mouseMode: MouseMode;
  onMouseModeChange: (mode: MouseMode) => void;
  onTerminalCommand: (sessionId: string, command: string) => void;
  onHumanInput: (sessionId: string) => void;
  onApprovePermission: (sessionId: string) => void;
  onRestartSession: (sessionId: string) => void;
  onKillSession: (sessionId: string) => void;
  onOpenHookConfig: (adapter: 'claude' | 'agy' | 'mcp') => void;
}

const DARK_XTERM_THEME = {
  background: '#0B0E14',
  foreground: '#E2E8F0',
  cursor: '#38BDF8',
  cursorAccent: '#0B0E14',
  selectionBackground: 'rgba(56, 189, 248, 0.28)',
  black: '#1E293B',
  red: '#F87171',
  green: '#34D399',
  yellow: '#FBBF24',
  blue: '#60A5FA',
  magenta: '#C084FC',
  cyan: '#22D3EE',
  white: '#E2E8F0',
  brightBlack: '#64748B',
  brightRed: '#FCA5A5',
  brightGreen: '#6EE7B7',
  brightYellow: '#FDE68A',
  brightBlue: '#93C5FD',
  brightMagenta: '#D8B4FE',
  brightCyan: '#67E8F9',
  brightWhite: '#F8FAFC',
};

const LIGHT_XTERM_THEME = {
  background: '#0F141C',
  foreground: '#E2E8F0',
  cursor: '#38BDF8',
  cursorAccent: '#0F141C',
  selectionBackground: 'rgba(56, 189, 248, 0.3)',
  black: '#1E293B',
  red: '#F87171',
  green: '#34D399',
  yellow: '#FBBF24',
  blue: '#60A5FA',
  magenta: '#C084FC',
  cyan: '#22D3EE',
  white: '#E2E8F0',
};

export function TerminalFocusView({
  session,
  transcriptLines,
  theme,
  mouseMode,
  onMouseModeChange,
  onTerminalCommand,
  onHumanInput,
  onApprovePermission,
  onRestartSession,
  onKillSession,
  onOpenHookConfig,
}: TerminalFocusViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const writtenCountRef = useRef(0);
  const lineBufferRef = useRef('');
  const sessionRef = useRef<SessionRecord | null>(session);
  const onCommandRef = useRef(onTerminalCommand);
  const onHumanInputRef = useRef(onHumanInput);
  const encoderRef = useRef(new TextEncoder());

  sessionRef.current = session;
  onCommandRef.current = onTerminalCommand;
  onHumanInputRef.current = onHumanInput;

  // Mount xterm once per selected session ID
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !session) return;

    const term = new XTerm({
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 13,
      lineHeight: 1.48,
      cursorBlink: session.status !== 'exited',
      scrollback: 5000,
      convertEol: true,
      theme: theme === 'dark' ? DARK_XTERM_THEME : LIGHT_XTERM_THEME,
    });

    const fitAddon = new FitAddon();
    const linksAddon = new WebLinksAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(linksAddon);
    term.open(el);

    termRef.current = term;
    fitRef.current = fitAddon;
    writtenCountRef.current = 0;
    lineBufferRef.current = '';

    const safeFit = () => {
      try {
        fitAddon.fit();
      } catch {
        // Ignore fit during rapid layout teardown
      }
    };

    const rafId = requestAnimationFrame(safeFit);
    const resizeObserver = new ResizeObserver(safeFit);
    resizeObserver.observe(el);

    const dataSub = term.onData((data) => {
      const current = sessionRef.current;
      if (!current || current.status === 'exited') return;
      onHumanInputRef.current(current.id);

      if (data === '\r') {
        const cmd = lineBufferRef.current;
        lineBufferRef.current = '';
        term.write(encoderRef.current.encode('\r\n'));
        if (cmd.trim() === 'clear') {
          term.clear();
          term.write(encoderRef.current.encode(`${current.agent_type}> `));
          return;
        }
        onCommandRef.current(current.id, cmd);
        return;
      }

      if (data === '\u007f') {
        if (lineBufferRef.current.length > 0) {
          lineBufferRef.current = lineBufferRef.current.slice(0, -1);
          term.write(encoderRef.current.encode('\b \b'));
        }
        return;
      }

      if (data === '\u0003') {
        lineBufferRef.current = '';
        term.write(encoderRef.current.encode(`^C\r\n${current.agent_type}> `));
        return;
      }

      if (data >= ' ') {
        lineBufferRef.current += data;
        term.write(encoderRef.current.encode(data));
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dataSub.dispose();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // Re-initialize terminal only when switching sessions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  // Write incremental Uint8Array lines to xterm (strictly prevents multi-byte UTF-8 truncation)
  useEffect(() => {
    const term = termRef.current;
    if (!term || !session) return;
    if (transcriptLines.length < writtenCountRef.current) {
      term.reset();
      writtenCountRef.current = 0;
    }
    const newLines = transcriptLines.slice(writtenCountRef.current);
    if (newLines.length === 0) return;

    const payload = newLines.join('\r\n') + '\r\n';
    term.write(encoderRef.current.encode(payload));
    writtenCountRef.current = transcriptLines.length;
  }, [transcriptLines, session]);

  // Update theme dynamically without tearing down terminal state
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.options.theme = theme === 'dark' ? DARK_XTERM_THEME : LIGHT_XTERM_THEME;
  }, [theme]);

  if (!session) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-slate-50 dark:bg-[#0B0E14]">
        <div className="text-center max-w-sm">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            No active terminal selected
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Select a session from the Fleet sidebar or create a new agent pane to attach over tmux.
          </p>
        </div>
      </div>
    );
  }

  const isHookSupported = session.agent_type === 'claude' || session.agent_type === 'agy';

  return (
    <section
      aria-label={`Terminal focus view for ${session.name}`}
      className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0B0E14]"
    >
      {/* Contextual Session Action Strip */}
      <div className="h-10 shrink-0 px-4 flex items-center justify-between gap-3 bg-slate-100/90 dark:bg-[#111620] border-b border-slate-200 dark:border-[#1E2532]">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {session.name}
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {session.workdir}
          </span>
          <span className="hidden md:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span
            className={`hidden md:inline font-medium whitespace-nowrap shrink-0 ${
              session.status === 'waiting_input'
                ? 'text-amber-600 dark:text-amber-400'
                : session.status === 'running'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : session.status === 'done'
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {getStatusLabel(session)}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {session.status === 'waiting_input' && session.status_reason === 'permission' && (
            <button
              type="button"
              onClick={() => onApprovePermission(session.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approve</span>
            </button>
          )}

          {/* Mouse Scroll / Select mode toggle */}
          <div className="hidden sm:flex items-center gap-2">
            <div
              role="group"
              aria-label="Terminal mouse mode"
              className="flex items-center p-0.5 rounded bg-slate-200/70 dark:bg-[#19202E] border border-slate-300/70 dark:border-[#263042]"
            >
              <button
                type="button"
                onClick={() => onMouseModeChange('scroll')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  mouseMode === 'scroll'
                    ? 'bg-white dark:bg-[#273144] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ScrollText className="w-3 h-3" />
                <span>Scroll</span>
              </button>
              <button
                type="button"
                onClick={() => onMouseModeChange('select')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  mouseMode === 'select'
                    ? 'bg-white dark:bg-[#273144] text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <MousePointerClick className="w-3 h-3" />
                <span>Select</span>
              </button>
            </div>
            {mouseMode === 'scroll' && (
              <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-500 whitespace-nowrap">
                Shift+drag to copy
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenHookConfig(isHookSupported ? (session.agent_type as 'claude' | 'agy') : 'mcp')}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#1C2433] rounded transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{isHookSupported ? 'Hook config' : 'MCP config'}</span>
          </button>

          <button
            type="button"
            onClick={() => onRestartSession(session.id)}
            aria-label={`Restart ${session.name}`}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#1C2433] rounded transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={() => onKillSession(session.id)}
            aria-label={`Remove ${session.name}`}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Kill</span>
          </button>
        </div>
      </div>

      {/* Live xterm.js Canvas */}
      <div
        ref={containerRef}
        data-testid="xterm-container"
        data-session-id={session.id}
        data-mouse-mode={mouseMode}
        className={`agenthub-xterm flex-1 min-h-0 overflow-hidden ${
          mouseMode === 'select' ? 'select-text cursor-text' : ''
        }`}
      />

      {/* Non-blocking Exited Pane Recovery Bar */}
      {session.status === 'exited' && (
        <div className="shrink-0 px-4 py-2.5 bg-[#131924] border-t border-[#242D3E] flex items-center justify-between gap-4">
          <div className="text-xs text-slate-300">
            <span className="font-medium text-slate-100">Pane exited</span>
            <span className="mx-2 text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              exit code {session.exit_code ?? 0} · scrollback preserved via remain-on-exit
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRestartSession(session.id)}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              Restart session
            </button>
            <button
              type="button"
              onClick={() => onKillSession(session.id)}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Remove pane
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
