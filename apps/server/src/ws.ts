import crypto from "node:crypto";
import net from "node:net";

const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

export function computeAccept(key: string): string {
  return crypto.createHash("sha1").update(key + WS_MAGIC).digest("base64");
}

export function encodeFrame(data: string | Buffer, opcode = 0x1): Buffer {
  const payload = typeof data === "string" ? Buffer.from(data, "utf8") : data;
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

export function encodeClose(code = 1000, reason = ""): Buffer {
  const reasonBuf = Buffer.from(reason, "utf8");
  const payload = Buffer.alloc(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  return encodeFrame(payload, 0x8);
}

export interface WsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
}

export function parseFrames(buffer: Buffer): { frames: WsFrame[]; rest: Buffer } {
  const frames: WsFrame[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 2 > buffer.length) break;
    const first = buffer[offset];
    const second = buffer[offset + 1];
    const fin = (first & 0x80) !== 0;
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let payloadLen = second & 0x7f;
    let headerLen = 2;
    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }
    let maskOffset = offset + headerLen;
    let payloadOffset = maskOffset;
    if (masked) {
      if (offset + headerLen + 4 > buffer.length) break;
      payloadOffset += 4;
    }
    if (offset + payloadOffset - offset + payloadLen > buffer.length) break;
    // compute total
    const total = (masked ? headerLen + 4 : headerLen) + payloadLen;
    if (offset + total > buffer.length) break;

    let payload = buffer.subarray(payloadOffset, payloadOffset + payloadLen);
    if (masked) {
      const mask = buffer.subarray(maskOffset, maskOffset + 4);
      const unmasked = Buffer.alloc(payloadLen);
      for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i % 4];
      payload = unmasked;
    }
    frames.push({ fin, opcode, payload });
    offset += total;
  }
  return { frames, rest: buffer.subarray(offset) };
}

export class WsConnection {
  socket: net.Socket;
  buffer: Buffer = Buffer.alloc(0);
  private messageHandlers: Array<(data: string) => void> = [];
  private closeHandlers: Array<(code: number, reason: string) => void> = [];
  private errorHandlers: Array<(err: Error) => void> = [];

  constructor(socket: net.Socket) {
    this.socket = socket;
    socket.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      const { frames, rest } = parseFrames(this.buffer);
      this.buffer = rest;
      for (const frame of frames) {
        if (frame.opcode === 0x1) {
          const text = frame.payload.toString("utf8");
          for (const h of this.messageHandlers) h(text);
        } else if (frame.opcode === 0x2) {
          // binary; treat as text
          const text = frame.payload.toString("utf8");
          for (const h of this.messageHandlers) h(text);
        } else if (frame.opcode === 0x8) {
          let code = 1000;
          let reason = "";
          if (frame.payload.length >= 2) {
            code = frame.payload.readUInt16BE(0);
            reason = frame.payload.subarray(2).toString("utf8");
          }
          try { this.socket.write(encodeClose(code, reason)); } catch {}
          this.socket.end();
          for (const h of this.closeHandlers) h(code, reason);
        } else if (frame.opcode === 0x9) {
          // ping -> pong
          try { this.socket.write(encodeFrame(frame.payload, 0xA)); } catch {}
        }
        // pong ignored
      }
    });
    socket.on("close", () => {
      for (const h of this.closeHandlers) h(1000, "socket_closed");
    });
    socket.on("error", (err) => {
      for (const h of this.errorHandlers) h(err);
    });
  }

  onMessage(cb: (data: string) => void) { this.messageHandlers.push(cb); }
  onClose(cb: (code: number, reason: string) => void) { this.closeHandlers.push(cb); }
  onError(cb: (err: Error) => void) { this.errorHandlers.push(cb); }

  send(data: string) {
    if (!this.socket.destroyed) this.socket.write(encodeFrame(data));
  }

  close(code = 1000, reason = "") {
    if (!this.socket.destroyed) {
      try { this.socket.write(encodeClose(code, reason)); } catch {}
      this.socket.end();
    }
  }
}

export function acceptUpgrade(req: any, socket: net.Socket, head: Buffer): WsConnection {
  const key = req.headers["sec-websocket-key"];
  const accept = computeAccept(key);
  const headers = [
    "HTTP/1.1 101 Switching Protocols",
    "Upgrade: websocket",
    "Connection: Upgrade",
    "Sec-WebSocket-Accept: " + accept,
    "", ""
  ].join("\r\n");
  socket.write(headers);
  const conn = new WsConnection(socket);
  if (head && head.length) socket.unshift(head);
  return conn;
}
