import {
  Bell,
  BellOff,
  HardDrive,
  Keyboard,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  PanelLeft,
  Plus,
  Sun,
  Terminal,
} from 'lucide-react';
import type { SessionRecord, ViewMode } from '../types/agenthub';

interface TopBarProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  activeSession: SessionRecord | null;
  totalSessions: number;
  attentionCount: number;
  unreadBusCount: number;
  busOpen: boolean;
  onToggleBus: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
  onOpenNewSession: () => void;
  onOpenShortcuts: () => void;
  onLockConsole: () => void;
  wsConnected: boolean;
}

export function TopBar({
  viewMode,
  onViewModeChange,
  activeSession,
  totalSessions,
  attentionCount,
  unreadBusCount,
  busOpen,
  onToggleBus,
  sidebarOpen,
  onToggleSidebar,
  theme,
  onToggleTheme,
  notificationsEnabled,
  onToggleNotifications,
  onOpenNewSession,
  onOpenShortcuts,
  onLockConsole,
  wsConnected,
}: TopBarProps) {
  return (
    <header className="h-12 shrink-0 flex items-center justify-between gap-4 px-4 bg-white dark:bg-[#0F131B] border-b border-slate-200 dark:border-[#1E2532]">
      {/* Zone 1: Brand wordmark + contextual breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Collapse fleet sidebar' : 'Expand fleet sidebar'}
          aria-expanded={sidebarOpen}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#19202D] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          AgentHub
        </span>

        <span className="text-slate-300 dark:text-slate-700 select-none" aria-hidden="true">
          /
        </span>

        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 min-w-0">
          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
            {viewMode === 'focus'
              ? activeSession
                ? activeSession.name
                : 'No session selected'
              : viewMode === 'grid'
                ? 'Grid Peek'
                : 'Google Drive'}
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline font-mono tabular-nums whitespace-nowrap shrink-0">
            {totalSessions} sessions
            {attentionCount > 0 ? ` · ${attentionCount} attention` : ''}
          </span>
        </div>
      </div>

      {/* Zone 2: Focus / Grid Peek segmented switcher */}
      <div
        role="tablist"
        aria-label="Workspace view mode"
        className="flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-[#161C27] border border-slate-200/80 dark:border-[#232B3A] shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'focus'}
          onClick={() => onViewModeChange('focus')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 ${
            viewMode === 'focus'
              ? 'bg-white dark:bg-[#232B3A] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>Focus</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'grid'}
          onClick={() => onViewModeChange('grid')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 ${
            viewMode === 'grid'
              ? 'bg-white dark:bg-[#232B3A] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Grid Peek</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'drive'}
          onClick={() => onViewModeChange('drive')}
          className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 ${
            viewMode === 'drive'
              ? 'bg-white dark:bg-[#232B3A] text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          <span>Drive</span>
        </button>
      </div>

      {/* Zone 3: Primary action + compact console controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          className="hidden lg:flex items-center gap-1.5 pr-2 mr-1 border-r border-slate-200 dark:border-[#1E2532] text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
          title="WebSocket /ws/events stream status"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            aria-hidden="true"
          />
          <span className="font-mono text-[11px]">{wsConnected ? 'WS live' : 'Reconnecting'}</span>
        </div>

        <button
          type="button"
          onClick={onOpenNewSession}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Session</span>
        </button>

        <button
          type="button"
          onClick={onToggleBus}
          aria-label="Toggle message bus drawer"
          aria-pressed={busOpen}
          className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500 ${
            busOpen
              ? 'bg-slate-100 dark:bg-[#1A2230] border-slate-300 dark:border-[#2C3649] text-slate-900 dark:text-slate-100'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#19202D] hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Bus</span>
          {unreadBusCount > 0 && (
            <span className="font-mono tabular-nums text-[11px] font-semibold text-sky-600 dark:text-sky-400">
              {unreadBusCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleNotifications}
          aria-label={notificationsEnabled ? 'Disable browser notifications' : 'Enable browser notifications'}
          aria-pressed={notificationsEnabled}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#19202D] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          {notificationsEnabled ? <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400" /> : <BellOff className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#19202D] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="Keyboard shortcuts"
          className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#19202D] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onLockConsole}
          aria-label="Lock console and view auth login"
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#19202D] transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <Lock className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
