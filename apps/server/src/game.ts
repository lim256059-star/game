export const WORLD_WIDTH = 1000;
export const WORLD_HEIGHT = 1000;
export const TICK_HZ = 20;
export const TICK_MS = 50;
export const INITIAL_FISH_COUNT = 15;
export const MAX_FISH = 15;
export const FISH_SPAWN_INTERVAL_MS = 2000;
export const GAME_DURATION_MS = 180000;
export const EMPTY_ROOM_TIMEOUT_MS = 120000;
export const RECONNECT_WINDOW_MS = 15000;
export const PLAYER_BASE_SPEED = 200;
export const PLAYER_BASE_RADIUS = 10;
export const FISH_RADIUS = 5;
export const ITEM_RADIUS = 5;
export const BOOST_COOLDOWN_MS = 5000;
export const BOOST_DURATION_MS = 1000;
export const BOOST_SPEED_MULTIPLIER = 1.6;
export const ITEM_SPAWN_INTERVAL_MS = 15000;
export const MAX_ITEMS = 2;
export const ITEM_COOLDOWN_REDUCTION_MS = 2000;
export const FISH_SPEED_MIN = 40;
export const FISH_SPEED_MAX = 80;

export interface Player {
  id: string;
  role: "host" | "guest";
  x: number;
  y: number;
  size: number;
  fishEaten: number;
  connected: boolean;
  inputX: number;
  inputY: number;
  boostActive: boolean;
  boostRemainingMs: number;
  boostCooldownMs: number;
}

export interface Fish {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Item {
  id: string;
  x: number;
  y: number;
  type: "cooldown";
}

export interface GameState {
  roomCode: string;
  seed: number;
  rngState: number;
  tick: number;
  serverTimeMs: number;
  phase: "waiting" | "playing" | "paused" | "ended";
  remainingMs: number;
  reconnectDeadlineMs: number | null;
  players: Player[];
  fish: Fish[];
  items: Item[];
  spawnFishAccumulatorMs: number;
  spawnItemAccumulatorMs: number;
  winnerId: string | null;
  isDraw: boolean;
  endReason: string | null;
  nextFishId: number;
  nextItemId: number;
}

export interface CreateGameOptions {
  seed?: number;
  roomCode?: string;
  hostId?: string;
  guestId?: string;
  phase?: GameState["phase"];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function rng(state: GameState): number {
  state.rngState = (state.rngState * 1664525 + 1013904223) >>> 0;
  return state.rngState / 0x100000000;
}

function makeFish(state: GameState): Fish {
  const x = FISH_RADIUS + rng(state) * (WORLD_WIDTH - FISH_RADIUS * 2);
  const y = FISH_RADIUS + rng(state) * (WORLD_HEIGHT - FISH_RADIUS * 2);
  const angle = rng(state) * Math.PI * 2;
  const speed = FISH_SPEED_MIN + rng(state) * (FISH_SPEED_MAX - FISH_SPEED_MIN);
  return { id: `f${state.nextFishId++}`, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

function makeItem(state: GameState): Item {
  const x = ITEM_RADIUS + rng(state) * (WORLD_WIDTH - ITEM_RADIUS * 2);
  const y = ITEM_RADIUS + rng(state) * (WORLD_HEIGHT - ITEM_RADIUS * 2);
  return { id: `i${state.nextItemId++}`, x, y, type: "cooldown" };
}

export function createGameState(options: CreateGameOptions = {}): GameState {
  const seed = options.seed ?? 1;
  const state: GameState = {
    roomCode: options.roomCode ?? "TEST01",
    seed,
    rngState: seed >>> 0 || 1,
    tick: 0,
    serverTimeMs: 0,
    phase: options.phase ?? "playing",
    remainingMs: GAME_DURATION_MS,
    reconnectDeadlineMs: null,
    players: [
      { id: options.hostId ?? "p1", role: "host", x: 250, y: 500, size: 1, fishEaten: 0, connected: true, inputX: 0, inputY: 0, boostActive: false, boostRemainingMs: 0, boostCooldownMs: 0 },
      { id: options.guestId ?? "p2", role: "guest", x: 750, y: 500, size: 1, fishEaten: 0, connected: true, inputX: 0, inputY: 0, boostActive: false, boostRemainingMs: 0, boostCooldownMs: 0 },
    ],
    fish: [],
    items: [],
    spawnFishAccumulatorMs: 0,
    spawnItemAccumulatorMs: 0,
    winnerId: null,
    isDraw: false,
    endReason: null,
    nextFishId: 1,
    nextItemId: 1,
  };
  if (state.phase === "playing") {
    for (let i = 0; i < INITIAL_FISH_COUNT; i++) state.fish.push(makeFish(state));
  }
  return state;
}

export function createWaitingRoomState(options: CreateGameOptions = {}): GameState {
  const state = createGameState({ ...options, phase: "waiting" });
  // Waiting rooms contain only the host until a guest joins.
  state.players = state.players.filter((p) => p.role === "host");
  return state;
}

export function applyInput(state: GameState, playerId: string, dx: number, dy: number): boolean {
  if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return false;
  let x = clamp(dx, -1, 1);
  let y = clamp(dy, -1, 1);
  const len = Math.sqrt(x * x + y * y);
  if (len > 1) { x /= len; y /= len; }
  player.inputX = x;
  player.inputY = y;
  return true;
}

export function requestBoost(state: GameState, playerId: string): boolean {
  if (state.phase !== "playing") return false;
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return false;
  if (player.boostCooldownMs > 0) return false;
  player.boostActive = true;
  player.boostRemainingMs = BOOST_DURATION_MS;
  player.boostCooldownMs = BOOST_COOLDOWN_MS;
  return true;
}

function playerRadius(size: number): number {
  return size * PLAYER_BASE_RADIUS;
}

function endGame(state: GameState, winnerId: string | null, reason: string, isDraw = false): void {
  state.phase = "ended";
  state.winnerId = winnerId;
  state.endReason = reason;
  state.isDraw = isDraw;
}

export function tickGame(state: GameState, deltaMs: number): GameState {
  if (state.phase !== "playing") return state;
  const dt = deltaMs / 1000;
  state.tick += 1;
  state.serverTimeMs += deltaMs;
  state.remainingMs -= deltaMs;


  // Movement.
  for (const player of state.players) {
    const speed = PLAYER_BASE_SPEED * (player.boostActive ? BOOST_SPEED_MULTIPLIER : 1);
    const vx = player.inputX * speed;
    const vy = player.inputY * speed;
    player.x = clamp(player.x + vx * dt, 0, WORLD_WIDTH);
    player.y = clamp(player.y + vy * dt, 0, WORLD_HEIGHT);
  }
  for (const fish of state.fish) {
    fish.x += fish.vx * dt;
    fish.y += fish.vy * dt;
    if (fish.x < FISH_RADIUS) { fish.x = FISH_RADIUS; fish.vx = Math.abs(fish.vx); }
    if (fish.x > WORLD_WIDTH - FISH_RADIUS) { fish.x = WORLD_WIDTH - FISH_RADIUS; fish.vx = -Math.abs(fish.vx); }
    if (fish.y < FISH_RADIUS) { fish.y = FISH_RADIUS; fish.vy = Math.abs(fish.vy); }
    if (fish.y > WORLD_HEIGHT - FISH_RADIUS) { fish.y = WORLD_HEIGHT - FISH_RADIUS; fish.vy = -Math.abs(fish.vy); }
  }

  for (const player of state.players) {
    if (player.boostActive) {
      player.boostRemainingMs -= deltaMs;
      if (player.boostRemainingMs <= 0) { player.boostActive = false; player.boostRemainingMs = 0; }
    }
    if (player.boostCooldownMs > 0) player.boostCooldownMs = Math.max(0, player.boostCooldownMs - deltaMs);
  }

  // Player eats fish.
  for (const player of state.players) {
    const r = playerRadius(player.size);
    const eaten: string[] = [];
    for (const fish of state.fish) {
      if (dist(player.x, player.y, fish.x, fish.y) <= r + FISH_RADIUS) eaten.push(fish.id);
    }
    for (const id of eaten) {
      state.fish = state.fish.filter((f) => f.id !== id);
      player.size += 0.1;
      player.fishEaten += 1;
    }
  }

  // Item pickup.
  for (const player of state.players) {
    const r = playerRadius(player.size);
    const picked: string[] = [];
    for (const item of state.items) {
      if (dist(player.x, player.y, item.x, item.y) <= r + ITEM_RADIUS) picked.push(item.id);
    }
    for (const id of picked) {
      state.items = state.items.filter((i) => i.id !== id);
      player.boostCooldownMs = Math.max(0, player.boostCooldownMs - ITEM_COOLDOWN_REDUCTION_MS);
    }
  }

  // Player vs player.
  if (state.players.length >= 2) {
    const [a, b] = state.players;
    const ra = playerRadius(a.size), rb = playerRadius(b.size);
    if (dist(a.x, a.y, b.x, b.y) <= ra + rb) {
      if (a.size > b.size) endGame(state, a.id, "eaten");
      else if (b.size > a.size) endGame(state, b.id, "eaten");
    }
  }

  if (state.phase === "ended") return state;

  // Timeout.
  if (state.remainingMs <= 0) {
    state.remainingMs = 0;
    const [a, b] = state.players;
    if (a.size > b.size) endGame(state, a.id, "timeout");
    else if (b.size > a.size) endGame(state, b.id, "timeout");
    else endGame(state, null, "timeout", true);
  }

  if (state.phase === "ended") return state;

  // Spawn fish.
  state.spawnFishAccumulatorMs += deltaMs;
  while (state.spawnFishAccumulatorMs >= FISH_SPAWN_INTERVAL_MS && state.fish.length < MAX_FISH) {
    state.spawnFishAccumulatorMs -= FISH_SPAWN_INTERVAL_MS;
    state.fish.push(makeFish(state));
  }
  if (state.fish.length >= MAX_FISH) state.spawnFishAccumulatorMs = Math.min(state.spawnFishAccumulatorMs, FISH_SPAWN_INTERVAL_MS - 1);

  // Spawn items.
  state.spawnItemAccumulatorMs += deltaMs;
  while (state.spawnItemAccumulatorMs >= ITEM_SPAWN_INTERVAL_MS && state.items.length < MAX_ITEMS) {
    state.spawnItemAccumulatorMs -= ITEM_SPAWN_INTERVAL_MS;
    state.items.push(makeItem(state));
  }
  if (state.items.length >= MAX_ITEMS) state.spawnItemAccumulatorMs = Math.min(state.spawnItemAccumulatorMs, ITEM_SPAWN_INTERVAL_MS - 1);

  return state;
}

export function startRoomState(state: GameState): void {
  state.phase = "playing";
  state.remainingMs = GAME_DURATION_MS;
  state.tick = 0;
  state.serverTimeMs = 0;
  state.fish = [];
  state.items = [];
  state.spawnFishAccumulatorMs = 0;
  state.spawnItemAccumulatorMs = 0;
  state.winnerId = null;
  state.isDraw = false;
  state.endReason = null;
  for (let i = 0; i < INITIAL_FISH_COUNT; i++) state.fish.push(makeFish(state));
}

export function getSnapshot(state: GameState) {
  return {
    v: 1,
    type: "room_state",
    tick: state.tick,
    serverTimeMs: state.serverTimeMs,
    phase: state.phase,
    roomCode: state.roomCode,
    world: { width: WORLD_WIDTH, height: WORLD_HEIGHT },
    remainingMs: state.remainingMs,
    reconnectDeadlineMs: state.reconnectDeadlineMs,
    players: state.players.map((p) => ({
      id: p.id,
      role: p.role,
      x: p.x,
      y: p.y,
      size: p.size,
      fishEaten: p.fishEaten,
      connected: p.connected,
      boost: { active: p.boostActive, remainingMs: p.boostRemainingMs, cooldownMs: p.boostCooldownMs },
    })),
    fish: state.fish.map((f) => ({ id: f.id, x: f.x, y: f.y })),
    items: state.items.map((i) => ({ id: i.id, x: i.x, y: i.y, type: i.type })),
  };
}

export function deterministicSerialize(state: GameState): string {
  return JSON.stringify(getSnapshot(state));
}



