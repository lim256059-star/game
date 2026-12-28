import crypto from "node:crypto";
import { createWaitingRoomState, startRoomState, tickGame, getSnapshot, applyInput, requestBoost, RECONNECT_WINDOW_MS, EMPTY_ROOM_TIMEOUT_MS } from "./game.ts";
import type { GameState } from "./game.ts";

export class RoomError extends Error {
  code: string;
  constructor(code: string, message = code) {
    super(message);
    this.code = code;
  }
}

export interface RoomSession {
  roomCode: string;
  playerId: string;
  role: "host" | "guest";
  sessionToken: string;
  phase: GameState["phase"];
}

export interface RoomRouter {
  set(roomCode: string, instanceId: string): void | Promise<void>;
  get(roomCode: string): string | null | Promise<string | null>;
  delete(roomCode: string): void | Promise<void>;
}

export class MemoryRoomRouter implements RoomRouter {
  private map = new Map<string, string>();
  set(roomCode: string, instanceId: string): void { this.map.set(roomCode, instanceId); }
  get(roomCode: string): string | null { return this.map.get(roomCode) ?? null; }
  delete(roomCode: string): void { this.map.delete(roomCode); }
  size(): number { return this.map.size; }
}

interface RoomPlayer { id: string; role: "host" | "guest"; }

interface Room {
  code: string;
  seed: number;
  state: GameState;
  hostId: string;
  guestId: string | null;
  tokens: Map<string, string>;
  tokenToPlayer: Map<string, string>;
  createdAt: number;
  startedAt: number | null;
  reconnectDeadline: number | null;
  disconnectedPlayers: Set<string>;
}

const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateRoomCode(existing: Set<string>): string {
  let code = "";
  do {
    code = "";
    for (let i = 0; i < 6; i++) code += ROOM_CODE_CHARS[crypto.randomInt(0, ROOM_CODE_CHARS.length)];
  } while (existing.has(code));
  return code;
}

function newToken(): string { return crypto.randomBytes(32).toString("hex"); }
function newId(prefix: string): string { return `${prefix}-${crypto.randomUUID()}`; }

export class RoomManager {
  private rooms = new Map<string, Room>();
  private now: () => number;
  private instanceId: string;
  private router: RoomRouter;

  constructor(options: { now?: () => number; instanceId?: string; router?: RoomRouter } = {}) {
    this.now = options.now ?? (() => Date.now());
    this.instanceId = options.instanceId ?? "instance-1";
    this.router = options.router ?? new MemoryRoomRouter();
  }

  activeRoomCount(): number { return this.rooms.size; }

  getActiveRoomCodes(): string[] { return [...this.rooms.keys()]; }

  destroyRoomByCode(code: string): void {
    const room = this.rooms.get(code);
    if (room) this.destroyRoom(room, "manual");
  }

  finalizeExpiredReconnect(roomCode: string): GameState | null {
    const room = this.rooms.get(roomCode);
    if (!room || room.state.phase !== "paused" || room.reconnectDeadline === null) return null;
    if (this.now() < room.reconnectDeadline) return null;
    if (room.disconnectedPlayers.size >= 2) {
      this.destroyRoom(room, "both_disconnected");
      return null;
    }
    const disconnected = [...room.disconnectedPlayers][0];
    const other = room.state.players.find((p) => p.id !== disconnected);
    room.state.phase = "ended";
    room.state.winnerId = other?.id ?? null;
    room.state.endReason = "disconnect";
    return room.state;
  }

  createRoom(): RoomSession {
    const code = generateRoomCode(new Set(this.rooms.keys()));
    const hostId = newId("host");
    const seed = crypto.randomInt(1, 0x7fffffff);
    const state = createWaitingRoomState({ roomCode: code, hostId, seed, phase: "waiting" });
    const token = newToken();
    const room: Room = {
      code, seed, state, hostId, guestId: null,
      tokens: new Map([[hostId, token]]),
      tokenToPlayer: new Map([[token, hostId]]),
      createdAt: this.now(), startedAt: null, reconnectDeadline: null, disconnectedPlayers: new Set(),
    };
    this.rooms.set(code, room);
    this.router.set(code, this.instanceId);
    return { roomCode: code, playerId: hostId, role: "host", sessionToken: token, phase: state.phase };
  }

  joinRoom(roomCode: string): RoomSession {
    const room = this.rooms.get(roomCode);
    if (!room) throw new RoomError("ROOM_NOT_FOUND");
    if (room.state.phase !== "waiting") throw new RoomError("ROOM_ALREADY_STARTED");
    if (room.guestId) throw new RoomError("ROOM_FULL");
    const guestId = newId("guest");
    const token = newToken();
    room.guestId = guestId;
    room.tokens.set(guestId, token);
    room.tokenToPlayer.set(token, guestId);
    room.state.players.push({ id: guestId, role: "guest", x: 750, y: 500, size: 1, fishEaten: 0, connected: true, inputX: 0, inputY: 0, boostActive: false, boostRemainingMs: 0, boostCooldownMs: 0 });
    return { roomCode, playerId: guestId, role: "guest", sessionToken: token, phase: room.state.phase };
  }

  startGame(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) throw new RoomError("ROOM_NOT_FOUND");
    if (playerId !== room.hostId) throw new RoomError("NOT_HOST");
    if (room.state.players.length < 2) throw new RoomError("NOT_ENOUGH_PLAYERS");
    if (room.state.phase !== "waiting") throw new RoomError("NOT_PLAYING");
    startRoomState(room.state);
    room.startedAt = this.now();
  }

  applyInput(roomCode: string, playerId: string, dx: number, dy: number): boolean {
    const room = this.rooms.get(roomCode);
    if (!room) throw new RoomError("ROOM_NOT_FOUND");
    if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy)) {
      throw new RoomError("INVALID_INPUT");
    }
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player || !player.connected) return false;
    if (room.state.phase !== "playing") return false;
    return applyInput(room.state, playerId, dx, dy);
  }

  requestBoost(roomCode: string, playerId: string): boolean {
    const room = this.rooms.get(roomCode);
    if (!room) throw new RoomError("ROOM_NOT_FOUND");
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player || !player.connected) return false;
    if (room.state.phase !== "playing") return false;
    return requestBoost(room.state, playerId);
  }

  getRoomState(roomCode: string): GameState | null {
    return this.rooms.get(roomCode)?.state ?? null;
  }

  getSnapshot(roomCode: string) {
    const state = this.getRoomState(roomCode);
    return state ? getSnapshot(state) : null;
  }

  disconnect(roomCode: string, playerId: string): { destroyed: boolean; winnerId: string | null } {
    const room = this.rooms.get(roomCode);
    if (!room) return { destroyed: false, winnerId: null };
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) return { destroyed: false, winnerId: null };
    player.connected = false;
    room.disconnectedPlayers.add(playerId);

    if (room.state.phase === "waiting") {
      if (playerId === room.hostId) {
        this.destroyRoom(room, "host_left");
        return { destroyed: true, winnerId: null };
      }
      // Guest leaves during waiting: remove guest and keep waiting.
      room.state.players = room.state.players.filter((p) => p.id !== playerId);
      room.guestId = null;
      room.tokens.delete(playerId);
      for (const [t, pid] of room.tokenToPlayer) if (pid === playerId) room.tokenToPlayer.delete(t);
      room.disconnectedPlayers.delete(playerId);
      return { destroyed: false, winnerId: null };
    }

    if (room.state.phase === "playing") {
      const other = room.state.players.find((p) => p.id !== playerId);
      if (room.disconnectedPlayers.size >= 2) {
        this.destroyRoom(room, "both_disconnected");
        return { destroyed: true, winnerId: null };
      }
      room.state.phase = "paused";
      room.reconnectDeadline = this.now() + RECONNECT_WINDOW_MS;
      return { destroyed: false, winnerId: null };
    }

    if (room.state.phase === "paused") {
      if (room.disconnectedPlayers.size >= 2) {
        this.destroyRoom(room, "both_disconnected");
        return { destroyed: true, winnerId: null };
      }
    }
    return { destroyed: false, winnerId: null };
  }

  reconnect(roomCode: string, sessionToken: string): RoomSession {
    const room = this.rooms.get(roomCode);
    if (!room) throw new RoomError("ROOM_NOT_FOUND");
    const playerId = room.tokenToPlayer.get(sessionToken);
    if (!playerId) throw new RoomError("INVALID_TOKEN");
    if (room.tokenToPlayer.get(sessionToken) === undefined) throw new RoomError("INVALID_TOKEN");
    if (this.now() > (room.reconnectDeadline ?? Infinity) && room.state.phase === "paused") {
      // Expired: opponent wins.
      const other = room.state.players.find((p) => p.id !== playerId);
      const winnerId = other?.id ?? null;
      this.destroyRoom(room, "reconnect_expired");
      throw new RoomError("RECONNECT_EXPIRED");
    }
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) throw new RoomError("INVALID_TOKEN");
    player.connected = true;
    room.disconnectedPlayers.delete(playerId);
    if (room.state.phase === "paused" && room.state.players.every((p) => p.connected)) {
      room.state.phase = "playing";
      room.reconnectDeadline = null;
    }
    const role = player.role;
    return { roomCode, playerId, role, sessionToken, phase: room.state.phase };
  }

  leaveRoom(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    if (room.state.phase === "waiting") {
      if (playerId === room.hostId) this.destroyRoom(room, "host_left");
      else {
        room.state.players = room.state.players.filter((p) => p.id !== playerId);
        room.guestId = null;
        room.tokens.delete(playerId);
        for (const [t, pid] of room.tokenToPlayer) if (pid === playerId) room.tokenToPlayer.delete(t);
      }
    } else {
      this.disconnect(roomCode, playerId);
    }
  }

  sweep(now = this.now()): void {
    const expired: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.state.phase === "waiting" && now - room.createdAt >= EMPTY_ROOM_TIMEOUT_MS) {
        expired.push(room.code);
        continue;
      }
      if (room.state.phase === "paused" && room.reconnectDeadline !== null && now >= room.reconnectDeadline) {
        if (room.disconnectedPlayers.size >= 2) {
          expired.push(room.code);
        } else {
          // one disconnected: opponent wins
          const disconnected = [...room.disconnectedPlayers][0];
          const other = room.state.players.find((p) => p.id !== disconnected);
          room.state.phase = "ended";
          room.state.winnerId = other?.id ?? null;
          room.state.endReason = "disconnect";
          // remove after marking; keep snapshot? We'll destroy to release.
          expired.push(room.code);
        }
      }
    }
    for (const code of expired) {
      const room = this.rooms.get(code);
      if (room) this.destroyRoom(room, "sweep");
    }
  }

  private destroyRoom(room: Room, reason: string): void {
    this.rooms.delete(room.code);
    this.router.delete(room.code);
  }

  routerInstance(): RoomRouter { return this.router; }
}


