---
name: "agenthub-peers"
description: "Coordinate across heterogeneous local terminal agents (Claude Code, Codex, OpenCode, agy, Shell) via AgentHub MCP stdio tools or CLI."
---

# AgentHub Peer Collaboration Protocol

Use AgentHub to discover sibling agent sessions, delegate tasks, wait for completion without busy-polling, and inspect read-only output snapshots.

## Core Commands & Equivalent MCP Tools

1. **Discover peers**: `agenthub peers` (`list_peers`)
2. **Send a message**: `agenthub send <peer> "<message>"` (`send_message`)
3. **Read inbox**: `agenthub inbox` / `agenthub inbox --ack <id>` (`read_inbox` / `ack_message`)
4. **Wait for reply**: `agenthub wait --thread <thread_id> --timeout 120s` (`wait_for_reply`)
5. **Wait for peer state**: `agenthub wait --peer <name> --status done,waiting_input --timeout 120s` (`wait_for_status`)
6. **Read-only peek**: `agenthub peek <name> --lines 40` (`peek_peer`)

## Operating Rules

- Never poll in tight loops; prefer `wait_for_status` or `wait_for_reply`.
- Shared-process agents (`agy` or shared `opencode`) should use the CLI (which inherits `$AGENTHUB_SESSION_ID` per pane) or pass explicit `session` in MCP calls.
- Respect guarded wakeup downgrades (`notify_only`) when a peer is rate-limited, running a raw shell, or receiving active human keyboard input.
