import { useCallback, useEffect, useRef, useState } from "react";
import { getAuthToken } from "../../lib/api";
import { getActiveRoomSlug } from "../../lib/roomContext";
import {
  type StudioCollaborator,
  type StudioComment,
  type StudioPresenceUser,
  type StudioRole,
  type StudioShareSettings,
} from "./studioTypes";

export type StudioCollabStatus = "idle" | "connecting" | "connected" | "reconnecting";

export interface UseStudioCollabOptions {
  projectId: string | null;
  shareToken?: string | null;
  enabled: boolean;
  onRemoteOp?: (evt: {
    op_id: string;
    op_type: string;
    payload: any;
    revision: number;
    sender_id: string;
    sender_name: string;
  }) => void;
  onCommentEvent?: (evt: {
    action: "created" | "updated" | "deleted";
    comment: StudioComment;
    comments: StudioComment[];
  }) => void;
  onAccessChanged?: (evt: {
    role: StudioRole | null;
    revoked: boolean;
    reason?: string;
    collaborators?: StudioCollaborator[];
    share_settings?: StudioShareSettings;
  }) => void;
  onMetaUpdated?: (patch: { name?: string }) => void;
  onReconnectSync?: () => void;
}

function buildStudioWsUrl(): string {
  const token = getAuthToken();
  const slug = getActiveRoomSlug();
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const base = `${proto}//${window.location.host}/api/asli-studio/ws`;
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  if (slug) params.set("room", slug);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function useStudioCollab({
  projectId,
  shareToken,
  enabled,
  onRemoteOp,
  onCommentEvent,
  onAccessChanged,
  onMetaUpdated,
  onReconnectSync,
}: UseStudioCollabOptions) {
  const [status, setStatus] = useState<StudioCollabStatus>("idle");
  const [presence, setPresence] = useState<StudioPresenceUser[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<Map<string, StudioPresenceUser>>(new Map());
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [myColor, setMyColor] = useState<string>("#6366F1");
  const [serverRole, setServerRole] = useState<StudioRole | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const myClientIdRef = useRef<string | null>(null);
  const lastCursorSentRef = useRef(0);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);
  const hasConnectedOnceRef = useRef(false);

  const onRemoteOpRef = useRef(onRemoteOp);
  onRemoteOpRef.current = onRemoteOp;
  const onCommentEventRef = useRef(onCommentEvent);
  onCommentEventRef.current = onCommentEvent;
  const onAccessChangedRef = useRef(onAccessChanged);
  onAccessChangedRef.current = onAccessChanged;
  const onMetaUpdatedRef = useRef(onMetaUpdated);
  onMetaUpdatedRef.current = onMetaUpdated;
  const onReconnectSyncRef = useRef(onReconnectSync);
  onReconnectSyncRef.current = onReconnectSync;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Periodically prune idle remote cursors whose client didn't disconnect cleanly
  useEffect(() => {
    if (!enabled || !projectId) return;
    const iv = setInterval(() => {
      const now = Date.now();
      setRemoteCursors((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const [cid, cur] of next.entries()) {
          if (now - (cur.lastActive || 0) > 15000) {
            next.delete(cid);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 4000);
    return () => clearInterval(iv);
  }, [enabled, projectId]);

  useEffect(() => {
    if (!enabled || !projectId) {
      setStatus("idle");
      setPresence([]);
      setRemoteCursors(new Map());
      setMyClientId(null);
      myClientIdRef.current = null;
      return;
    }

    let closedByCleanup = false;
    hasConnectedOnceRef.current = false;
    reconnectAttemptRef.current = 0;

    const connect = () => {
      if (closedByCleanup || !mountedRef.current) return;
      setStatus(hasConnectedOnceRef.current ? "reconnecting" : "connecting");

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildStudioWsUrl());
      } catch {
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedByCleanup) {
          ws.close();
          return;
        }
        const wasReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        reconnectAttemptRef.current = 0;
        setStatus("connected");

        ws.send(
          JSON.stringify({
            type: "studio:join",
            project_id: projectId,
            ...(shareToken ? { share_token: shareToken } : {}),
          })
        );

        if (wasReconnect) {
          onReconnectSyncRef.current?.();
        }

        if (pingTimerRef.current) clearInterval(pingTimerRef.current);
        pingTimerRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: "ping" }));
            } catch {}
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        let msg: any = null;
        try {
          msg = JSON.parse(String(event.data || ""));
        } catch {
          return;
        }
        if (!msg || typeof msg !== "object") return;

        if (msg.type === "studio:joined" && msg.project_id === projectId) {
          myClientIdRef.current = msg.client_id || null;
          setMyClientId(msg.client_id || null);
          if (msg.color) setMyColor(msg.color);
          if (msg.role) setServerRole(msg.role);
          if (Array.isArray(msg.presence)) setPresence(msg.presence);
          return;
        }

        if (msg.type === "studio:presence" && msg.project_id === projectId) {
          const list: StudioPresenceUser[] = Array.isArray(msg.presence) ? msg.presence : [];
          setPresence(list);
          const aliveClients = new Set(list.map((u) => u.client_id));
          setRemoteCursors((prev) => {
            const next = new Map(prev);
            let changed = false;
            for (const cid of next.keys()) {
              if (!aliveClients.has(cid)) {
                next.delete(cid);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
          return;
        }

        if (msg.type === "studio:cursor" && msg.project_id === projectId) {
          if (msg.client_id && msg.client_id === myClientIdRef.current) return;
          const entry: StudioPresenceUser = {
            client_id: msg.client_id,
            user_id: msg.user_id,
            name: msg.name || "Kolaborator",
            avatar_url: msg.avatar_url || null,
            role: msg.role || "viewer",
            color: msg.color || "#6366F1",
            x: typeof msg.x === "number" ? msg.x : null,
            y: typeof msg.y === "number" ? msg.y : null,
            artboardId: msg.artboardId || null,
            selectedIds: Array.isArray(msg.selectedIds) ? msg.selectedIds : [],
            editingNodeId: msg.editingNodeId || null,
            lastActive: Date.now(),
          };
          setRemoteCursors((prev) => {
            const next = new Map(prev);
            next.set(entry.client_id, entry);
            return next;
          });
          return;
        }

        if (msg.type === "studio:op" && msg.project_id === projectId) {
          if (msg.sender_client_id && msg.sender_client_id === myClientIdRef.current) return;
          onRemoteOpRef.current?.({
            op_id: msg.op_id,
            op_type: msg.op_type,
            payload: msg.payload,
            revision: msg.revision,
            sender_id: msg.sender_id,
            sender_name: msg.sender_name || "Kolaborator",
          });
          return;
        }

        if (msg.type === "studio:comment" && msg.project_id === projectId) {
          onCommentEventRef.current?.({
            action: msg.action,
            comment: msg.comment,
            comments: Array.isArray(msg.comments) ? msg.comments : [],
          });
          return;
        }

        if (msg.type === "studio:access_changed" && msg.project_id === projectId) {
          if (msg.revoked) {
            setServerRole(null);
          } else if (msg.role) {
            setServerRole(msg.role);
          }
          onAccessChangedRef.current?.({
            role: msg.role || null,
            revoked: Boolean(msg.revoked),
            reason: msg.reason,
            collaborators: msg.collaborators,
            share_settings: msg.share_settings,
          });
          return;
        }

        if (msg.type === "studio:meta_updated" && msg.project_id === projectId) {
          onMetaUpdatedRef.current?.(msg.patch || {});
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (closedByCleanup || !mountedRef.current) return;
        scheduleReconnect();
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {}
      };
    };

    const scheduleReconnect = () => {
      if (closedByCleanup || !mountedRef.current) return;
      setStatus("reconnecting");
      const delay = Math.min(8000, 900 * Math.pow(1.6, reconnectAttemptRef.current));
      reconnectAttemptRef.current += 1;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(connect, delay);
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "studio:leave", project_id: projectId }));
          }
          ws.close();
        } catch {}
      }
    };
  }, [enabled, projectId, shareToken]);

  const sendCursor = useCallback(
    (payload: {
      x: number | null;
      y: number | null;
      artboardId?: string | null;
      selectedIds?: string[];
      editingNodeId?: string | null;
    }) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      if (now - lastCursorSentRef.current < 32) return;
      lastCursorSentRef.current = now;
      try {
        ws.send(
          JSON.stringify({
            type: "studio:cursor",
            ...payload,
          })
        );
      } catch {}
    },
    []
  );

  const sendOp = useCallback(
    (opType: string, payload: any) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return null;
      const opId = `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        ws.send(
          JSON.stringify({
            type: "studio:op",
            op_id: opId,
            op_type: opType,
            payload,
            ...(shareToken ? { share_token: shareToken } : {}),
          })
        );
        return opId;
      } catch {
        return null;
      }
    },
    [shareToken]
  );

  return {
    status,
    presence,
    remoteCursors,
    myClientId,
    myColor,
    serverRole,
    sendCursor,
    sendOp,
  };
}
