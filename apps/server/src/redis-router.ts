import { execFileSync } from "node:child_process";
import { RoomError } from "./rooms.ts";
import type { RoomRouter } from "./rooms.ts";

export interface RedisRouterOptions {
  cliPath?: string;
  instanceId?: string;
  host?: string;
  port?: number;
}

export class RedisRoomRouter implements RoomRouter {
  private cliPath: string;
  private instanceId: string;
  private host: string;
  private port: number;

  constructor(options: RedisRouterOptions = {}) {
    this.cliPath = options.cliPath ?? "C:\\Program Files\\Redis\\redis-cli.exe";
    this.instanceId = options.instanceId ?? "instance-1";
    this.host = options.host ?? "127.0.0.1";
    this.port = options.port ?? 6379;
  }

  private run(args: string[]): string {
    try {
      const out = execFileSync(this.cliPath, ["-h", this.host, "-p", String(this.port), ...args], {
        encoding: "utf8",
        timeout: 3000,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return (out ?? "").trim();
    } catch {
      throw new RoomError("SERVICE_UNAVAILABLE");
    }
  }

  set(roomCode: string, instanceId: string): void {
    const out = this.run(["SET", `room:route:${roomCode}`, instanceId ?? this.instanceId]);
    if (out !== "OK") throw new RoomError("SERVICE_UNAVAILABLE");
  }

  get(roomCode: string): string | null {
    const out = this.run(["GET", `room:route:${roomCode}`]);
    if (out === "" || out === "(nil)" || out.toLowerCase() === "nil") return null;
    return out;
  }

  delete(roomCode: string): void {
    this.run(["DEL", `room:route:${roomCode}`]);
  }

  size(): number {
    const out = this.run(["KEYS", "room:route:*"]);
    if (!out || out.startsWith("(empty")) return 0;
    return out.split(/\r?\n/).filter((line) => line.includes("room:route:")).length;
  }
}
