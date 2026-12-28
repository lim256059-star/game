import http from "node:http";
import { RoomManager, MemoryRoomRouter, RoomError } from "./rooms.ts";
import { tickGame, getSnapshot } from "./game.ts";
import { acceptUpgrade, WsConnection } from "./ws.ts";

export interface ServerOptions {
  port?: number;
  router?: InstanceType<typeof MemoryRoomRouter> | any;
  manager?: RoomManager;
}

interface Binding {
  roomCode: string;
  playerId: string;
  role: "host" | "guest";
  sessionToken: string;
}

export function createGameServer(options: ServerOptions = {}) {
  const router = options.router ?? new MemoryRoomRouter();
  const manager = options.manager ?? new RoomManager({ router });
  const connections = new Set<WsConnection>();
  const bindings = new Map<WsConnection, Binding>();
  const roomConns = new Map<string, Set<WsConnection>>();
  const lastActivity = new Map<WsConnection, number>();

  function send(conn: WsConnection, obj: any) {
    conn.send(JSON.stringify(obj));
  }

  function sendError(conn: WsConnection, code: string, requestType?: string) {
    send(conn, { v: 1, type: "error", code, message: code, requestType: requestType ?? null });
  }

  function addRoomConn(roomCode: string, conn: WsConnection) {
    let set = roomConns.get(roomCode);
    if (!set) { set = new Set(); roomConns.set(roomCode, set); }
    set.add(conn);
  }

  function removeRoomConn(roomCode: string, conn: WsConnection) {
    const set = roomConns.get(roomCode);
    if (set) { set.delete(conn); if (set.size === 0) roomConns.delete(roomCode); }
  }

  function broadcastRaw(roomCode: string, payload: string) {
    const set = roomConns.get(roomCode);
    if (!set) return;
    for (const c of set) c.send(payload);
  }

  function broadcastRoomState(roomCode: string) {
    const snap = manager.getSnapshot(roomCode);
    if (!snap) return;
    broadcastRaw(roomCode, JSON.stringify(snap));
  }

  function broadcastGameEnded(roomCode: string, state: any) {
    const snap = getSnapshot(state);
    const msg = JSON.stringify({ v: 1, type: "game_ended", reason: state.endReason, winnerId: state.winnerId, isDraw: state.isDraw, players: snap.players });
    broadcastRaw(roomCode, msg);
  }

  function bind(conn: WsConnection, b: Binding) {
    bindings.set(conn, b);
    addRoomConn(b.roomCode, conn);
    lastActivity.set(conn, Date.now());
  }

  function unbind(conn: WsConnection) {
    const b = bindings.get(conn);
    if (!b) return null;
    bindings.delete(conn);
    removeRoomConn(b.roomCode, conn);
    lastActivity.delete(conn);
    return b;
  }

  function handleDisconnect(conn: WsConnection) {
    const b = unbind(conn);
    if (!b) return;
    const result = manager.disconnect(b.roomCode, b.playerId);
    if (result.destroyed) {
      cleanRoomConnections(b.roomCode);
      return;
    }
    const state = manager.getRoomState(b.roomCode);
    if (!state) return;
    if (state.phase === "paused") {
      broadcastRaw(b.roomCode, JSON.stringify({ v: 1, type: "game_paused", reason: "disconnect", reconnectDeadlineMs: state.reconnectDeadlineMs }));
    } else if (state.phase === "ended") {
      broadcastGameEnded(b.roomCode, state);
    }
  }

  function cleanRoomConnections(roomCode: string) {
    const set = roomConns.get(roomCode);
    if (set) {
      for (const c of set) { bindings.delete(c); lastActivity.delete(c); }
      roomConns.delete(roomCode);
    }
  }

  function handleMessage(conn: WsConnection, raw: string) {
    lastActivity.set(conn, Date.now());
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      sendError(conn, "INVALID_MESSAGE", null);
      return;
    }
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") {
      sendError(conn, "INVALID_MESSAGE", null);
      return;
    }
    const type = msg.type;
    const knownTypes = new Set(["create_room","join_room","reconnect","start_game","input","boost","leave_room","ping"]);
    if (!knownTypes.has(type)) { sendError(conn, "UNKNOWN_TYPE", type); return; }
    const binding = bindings.get(conn);

    if (type === "ping") {
      send(conn, { v: 1, type: "pong" });
      return;
    }

    if (type === "create_room") {
      if (binding) { sendError(conn, "INVALID_MESSAGE", type); return; }
      try {
        const session = manager.createRoom();
        bind(conn, { roomCode: session.roomCode, playerId: session.playerId, role: session.role, sessionToken: session.sessionToken });
        send(conn, { v: 1, type: "room_created", roomCode: session.roomCode, playerId: session.playerId, role: session.role, sessionToken: session.sessionToken, phase: session.phase });
        broadcastRoomState(session.roomCode);
      } catch (e: any) {
        sendError(conn, e?.code ?? "SERVICE_UNAVAILABLE", type);
      }
      return;
    }

    if (type === "join_room") {
      if (binding) { sendError(conn, "INVALID_MESSAGE", type); return; }
      const roomCode = typeof msg.roomCode === "string" ? msg.roomCode.toUpperCase() : "";
      if (!roomCode) { sendError(conn, "INVALID_MESSAGE", type); return; }
      try {
        const session = manager.joinRoom(roomCode);
        bind(conn, { roomCode: session.roomCode, playerId: session.playerId, role: session.role, sessionToken: session.sessionToken });
        send(conn, { v: 1, type: "room_joined", roomCode: session.roomCode, playerId: session.playerId, role: session.role, sessionToken: session.sessionToken, phase: session.phase });
        broadcastRoomState(session.roomCode);
      } catch (e: any) {
        sendError(conn, e?.code ?? "ROOM_NOT_FOUND", type);
      }
      return;
    }

    if (type === "reconnect") {
      if (binding) { sendError(conn, "INVALID_MESSAGE", type); return; }
      const roomCode = typeof msg.roomCode === "string" ? msg.roomCode.toUpperCase() : "";
      const token = typeof msg.sessionToken === "string" ? msg.sessionToken : "";
      if (!roomCode || !token) { sendError(conn, "INVALID_MESSAGE", type); return; }
      try {
        const session = manager.reconnect(roomCode, token);
        bind(conn, { roomCode: session.roomCode, playerId: session.playerId, role: session.role, sessionToken: session.sessionToken });
        const snap = manager.getSnapshot(session.roomCode);
        send(conn, { v: 1, type: "reconnect_state", roomCode: session.roomCode, playerId: session.playerId, role: session.role, sessionToken: session.sessionToken, snapshot: snap });
        broadcastRaw(session.roomCode, JSON.stringify({ v: 1, type: "game_resumed", tick: snap?.tick ?? 0 }));
        broadcastRoomState(session.roomCode);
      } catch (e: any) {
        sendError(conn, e?.code ?? "INVALID_TOKEN", type);
      }
      return;
    }

    if (!binding) {
      sendError(conn, "NOT_IN_ROOM", type);
      return;
    }

    if (type === "start_game") {
      try {
        manager.startGame(binding.roomCode, binding.playerId);
        broadcastRoomState(binding.roomCode);
      } catch (e: any) {
        sendError(conn, e?.code ?? "NOT_HOST", type);
      }
      return;
    }

    if (type === "input") {
      const dx = msg.dx;
      const dy = msg.dy;
      if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy)) {
        sendError(conn, "INVALID_INPUT", type);
        return;
      }
      try {
        const ok = manager.applyInput(binding.roomCode, binding.playerId, dx, dy);
        if (!ok) sendError(conn, "NOT_PLAYING", type);
      } catch (e: any) {
        sendError(conn, e?.code ?? "INVALID_INPUT", type);
      }
      return;
    }

    if (type === "boost") {
      try {
        const ok = manager.requestBoost(binding.roomCode, binding.playerId);
        if (!ok) {
          const state = manager.getRoomState(binding.roomCode);
          const player = state?.players.find((p: any) => p.id === binding.playerId);
          if (player && player.boostCooldownMs > 0) sendError(conn, "BOOST_ON_COOLDOWN", type);
          else sendError(conn, "NOT_PLAYING", type);
        }
      } catch (e: any) {
        sendError(conn, e?.code ?? "NOT_PLAYING", type);
      }
      return;
    }

    if (type === "leave_room") {
      manager.leaveRoom(binding.roomCode, binding.playerId);
      unbind(conn);
      const state = manager.getRoomState(binding.roomCode);
      if (state) broadcastRoomState(binding.roomCode);
      else cleanRoomConnections(binding.roomCode);
      return;
    }

    sendError(conn, "UNKNOWN_TYPE", type);
  }

  const server = http.createServer((req, res) => {
    res.writeHead(404);
    res.end();
  });

  server.on("upgrade", (req, socket: any, head: Buffer) => {
    if (req.headers.upgrade?.toLowerCase() !== "websocket") {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }
    const conn = acceptUpgrade(req, socket, head);
    connections.add(conn);
    lastActivity.set(conn, Date.now());
    conn.onMessage((data) => handleMessage(conn, data));
    conn.onClose(() => {
      connections.delete(conn);
      handleDisconnect(conn);
    });
    conn.onError(() => {
      connections.delete(conn);
      handleDisconnect(conn);
    });
  });

  const tickInterval = setInterval(() => {
    const now = Date.now();
    // Heartbeat timeout
    for (const conn of connections) {
      const last = lastActivity.get(conn) ?? now;
      if (now - last > 10000) {
        conn.close(1000, "heartbeat_timeout");
      }
    }
    for (const code of manager.getActiveRoomCodes()) {
      const state = manager.getRoomState(code);
      if (!state) continue;
      if (state.phase === "playing") {
        tickGame(state, 50);
        if (state.phase === "ended") {
          broadcastGameEnded(code, state);
          manager.destroyRoomByCode(code);
          cleanRoomConnections(code);
        } else {
          broadcastRoomState(code);
        }
      } else if (state.phase === "paused") {
        const ended = manager.finalizeExpiredReconnect(code);
        if (ended) {
          broadcastGameEnded(code, ended);
          manager.destroyRoomByCode(code);
          cleanRoomConnections(code);
        }
      }
    }
    manager.sweep(now);
  }, 50);

  function listen(port = 0): Promise<{ port: number; close: () => Promise<void> }> {
    return new Promise((resolve) => {
      server.listen(port, "127.0.0.1", () => {
        const addr = server.address() as any;
        resolve({
          port: addr.port,
          close: () => new Promise<void>((res) => {
            clearInterval(tickInterval);
            for (const c of connections) { try { c.close(); } catch {} }
            server.close(() => res());
          }),
        });
      });
    });
  }

  return { server, manager, router, listen, connections, bindings };
}

if (import.meta.url === (process.argv[1] ? new URL(`file://${process.argv[1].replace(/\\/g, "/")}`).href : "")) {
  const port = Number(process.env.PORT ?? 8080);
  createGameServer().listen(port).then(({ port: p }) => {
    console.log(`server listening on ws://127.0.0.1:${p}`);
  });
}
