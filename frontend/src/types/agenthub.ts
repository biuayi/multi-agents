export type AgentType = 'claude' | 'codex' | 'opencode' | 'agy' | 'shell';

export type SessionStatus =
  | 'starting'
  | 'running'
  | 'waiting_input'
  | 'done'
  | 'idle'
  | 'exited'
  | 'error';

export type StatusReason = 'permission' | 'rate_limited' | null;

export type WakePolicy = 'auto' | 'notify_only';

export type DeliveryMethod = 'woken' | 'notify_only' | 'read' | 'queued';

export type ViewMode = 'focus' | 'grid' | 'drive';

export type MouseMode = 'scroll' | 'select';

export interface SessionRecord {
  id: string;
  name: string;
  agent_type: AgentType;
  workdir: string;
  tmux_session: string;
  status: SessionStatus;
  status_reason: StatusReason;
  unread_done: boolean;
  unread_msgs: number;
  wake_policy: WakePolicy;
  exit_code: number | null;
  pane_in_mode: boolean;
  pane_current_command: string;
  has_draft: boolean;
  last_human_input_at: number;
  last_preview: string[];
  last_activity_at: number;
  created_at: number;
}

export interface BusMessage {
  id: number;
  thread_id: string;
  from_session_id: string;
  from_name: string;
  to_session_id: string;
  to_name: string;
  body: string;
  status: 'queued' | 'delivered' | 'acked';
  delivery_method: DeliveryMethod;
  downgrade_reason?: string;
  hop_count: number;
  created_at: number;
  acked_at?: number;
}

export interface CircuitBreakerState {
  open: boolean;
  reason: string | null;
  tripped_at: number | null;
  global_wakes_last_min: number;
  session_wakes_last_min: Record<string, number>;
}

export interface CreateSessionInput {
  name: string;
  agent_type: AgentType;
  workdir: string;
  wake_policy: WakePolicy;
}
