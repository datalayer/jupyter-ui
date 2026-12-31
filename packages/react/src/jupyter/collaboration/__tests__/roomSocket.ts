/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/*
 * The server's side of a Loro room, without a network: the welcome, then
 * the snapshot and the version in answer to the sync request, and every
 * update relayed to the other sockets of the room. A frame is one type
 * byte and a payload.
 */

import { LoroDoc } from 'loro-crdt';
import { writeMeta } from '@datalayer/loro-sync';
import { NotebookModel, type NotebookJSON } from '@datalayer/nbmodel';

const SYNC_REQUEST = 0x01;
const SYNC_SNAPSHOT = 0x02;
const UPDATE = 0x03;
const SYNC_DONE = 0x04;
const PRESENCE = 0x05;
const PRESENCE_REQUEST = 0x06;
const WELCOME = 0x0a;

const frame = (
  type: number,
  payload: Uint8Array = new Uint8Array(0)
): Uint8Array => {
  const bytes = new Uint8Array(payload.length + 1);
  bytes[0] = type;
  bytes.set(payload, 1);
  return bytes;
};

type RoomState = { doc: LoroDoc; sockets: Set<RoomSocket> };

const rooms = new Map<string, RoomState>();

/** The URLs the sockets were opened with, in order. */
export const opened: string[] = [];

/** Forget every room and every URL. */
export function resetRooms(): void {
  rooms.clear();
  opened.length = 0;
}

/**
 * What a room holds before anyone joins it. The server writes the room's
 * `meta` when it creates it, as here: a room without it is told its kind by
 * the first peer that may write, an update no opening of a real room sends.
 */
export function seedRoom(id: string, notebook: Partial<NotebookJSON>): LoroDoc {
  const doc = new LoroDoc();
  writeMeta(doc, 'notebook');
  const model = NotebookModel.fromJSON(doc, notebook);
  model.setState('document_id', id);
  model.dispose();
  doc.commit();
  rooms.set(id, { doc, sockets: new Set() });
  return doc;
}

/** The document of a room, as the server holds it. */
export function roomDoc(id: string): LoroDoc {
  const room = rooms.get(id);
  if (!room) {
    throw new Error(`no room ${id}`);
  }
  return room.doc;
}

/** Give `count` code cells `x = <index>`. */
export function cells(count: number): NotebookJSON['cells'] {
  return Array.from({ length: count }, (_unused, index) => ({
    id: `c${index}`,
    cell_type: 'code' as const,
    source: `x = ${index}`,
    metadata: {},
    outputs: [],
    execution_count: null,
  }));
}

/**
 * A WebSocket to a seeded room. `?token=reader` is a viewer, `?token=nope`
 * is refused (close 4003).
 */
export class RoomSocket {
  binaryType = 'arraybuffer';
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  private readonly room: RoomState | undefined;
  private readonly token: string | null;
  /** What this connection last said of its presence. */
  private presence: Uint8Array | null = null;

  constructor(url: string) {
    opened.push(url);
    const { pathname, searchParams } = new URL(url);
    this.room = rooms.get(decodeURIComponent(pathname.split('/').pop()!));
    this.token = searchParams.get('token');
    setTimeout(() => {
      if (!this.room || this.token === 'nope') {
        this.readyState = 3;
        this.onclose?.({ code: 4003, reason: 'refused' });
        return;
      }
      this.readyState = 1;
      this.room.sockets.add(this);
      // The first frame of a connection, before any answer.
      this.answer(
        frame(
          WELCOME,
          new TextEncoder().encode(
            JSON.stringify({
              access: this.token === 'reader' ? 'view' : 'update',
              kind: 'notebook',
            })
          )
        )
      );
      this.onopen?.();
    }, 0);
  }

  send(data: Uint8Array): void {
    const room = this.room!;
    const payload = data.subarray(1);
    switch (data[0]) {
      case SYNC_REQUEST:
        this.answer(
          frame(SYNC_SNAPSHOT, room.doc.export({ mode: 'snapshot' }))
        );
        this.answer(frame(SYNC_DONE, room.doc.oplogVersion().encode()));
        break;
      case UPDATE:
        if (this.token === 'reader') {
          break;
        }
        room.doc.import(payload);
        this.relay(data);
        break;
      case PRESENCE:
        this.presence = data.slice();
        this.relay(data);
        break;
      case PRESENCE_REQUEST:
        // Everyone already here.
        room.sockets.forEach(socket => {
          if (socket !== this && socket.presence) {
            this.answer(socket.presence);
          }
        });
        break;
    }
  }

  close(code = 1000): void {
    this.readyState = 3;
    this.room?.sockets.delete(this);
    this.onclose?.({ code, reason: '' });
  }

  private relay(data: Uint8Array): void {
    this.room!.sockets.forEach(socket => {
      if (socket !== this) {
        socket.answer(data.slice());
      }
    });
  }

  private answer(bytes: Uint8Array): void {
    setTimeout(() => {
      if (this.readyState === 1) {
        this.onmessage?.({ data: bytes });
      }
    }, 0);
  }
}
