/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The room the open notebook is edited in, when there is one.
 *
 * A notebook of the served directory has the room the host's Jupyter server
 * keeps for its path (`jupyter-server-nbmodel`, Loro backend): the server is
 * rooted in the served directory, so the notebook's path is the same on
 * both. Whether a server serves rooms is asked once per server and kept.
 *
 * A notebook of a space has the room the Datalayer cloud keeps for it,
 * behind its door, when the host says who is signed in.
 *
 * A notebook in a room is not held here as nbformat: the room is what it
 * is, and whoever keeps the room saves it. An example is in no room.
 *
 * No CRDT is loaded here: what the store and its tests read.
 *
 * @module plugin/rooms
 */

import type { NotebookRoomUser } from './splitViewState';

/** Where the open notebook's room is. */
export type NotebookRoom =
  /** On the host's Jupyter server, found by the notebook's path there. */
  | { kind: 'jupyter'; path: string }
  /** In the Datalayer cloud, found by the notebook's id in its space. */
  | { kind: 'datalayer'; documentId: string };

/** The Datalayer cloud, as the signed-in person reaches it. */
export type DatalayerCloud = {
  /** Where the doors of the rooms are asked: `https://<host>`. */
  runUrl: string;
  /** The person's token. */
  token: string;
};

/**
 * Who edits with others on this page, as the host knows it: its own
 * sign-in, read when a room is joined. Without it the notebooks of a space
 * are in no room here, and a room of the Jupyter server is joined
 * anonymously.
 */
export type NotebooksCollaboration = {
  /** Who is signed in, as a room shows them; nobody when signed out. */
  user: () => NotebookRoomUser | undefined;
  /** The cloud the spaces are of, and the person's token; none when signed out. */
  datalayer: () => DatalayerCloud | undefined;
  /** Told whenever somebody signs in or out. Returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void;
};

/** Why a notebook is in no room: what the split view's toggle says. */
export const NO_ROOM = {
  example:
    'An example is read-only, in no room: make a copy of it to edit it beside itself.',
  noServer:
    'This page was not given a Jupyter server: the notebook is in no room.',
  noRooms:
    'This Jupyter server does not serve notebook rooms: install jupyter-server-nbmodel.',
  unreachable:
    'The Jupyter server did not answer whether it serves notebook rooms: the notebook is in no room.',
  noCloud:
    'Nobody is signed in to Datalayer on this page: the notebook is a copy read from its space, in no room.',
  foreign:
    'This notebook is not kept by Datalayer: it is in no room this page can join.',
} as const;

/** What a Jupyter server answers of its rooms. */
export type JupyterRooms = 'rooms' | 'none' | 'unreachable';

const asked = new Map<string, Promise<JupyterRooms>>();

/**
 * Whether a Jupyter server serves notebook rooms: asked once per server,
 * and kept for the page. The session route of the rooms answers a path with
 * a `PUT`; asked with a `GET` it refuses the method (405) when it is there
 * and is not found (404) when the server has no rooms. A server that could
 * not be asked is asked again at the next notebook.
 */
export function jupyterRooms(jupyter: {
  url: string;
  token: string;
}): Promise<JupyterRooms> {
  const key = `${jupyter.url}\n${jupyter.token}`;
  let answer = asked.get(key);
  if (!answer) {
    answer = fetch(`${jupyter.url.replace(/\/+$/, '')}/api/loro/session/`, {
      headers: { Authorization: `token ${jupyter.token}` },
    })
      .then((response): JupyterRooms =>
        response.status === 405
          ? 'rooms'
          : response.status === 404
            ? 'none'
            : 'unreachable'
      )
      .catch((): JupyterRooms => 'unreachable')
      .then(rooms => {
        if (rooms === 'unreachable') {
          asked.delete(key);
        }
        return rooms;
      });
    asked.set(key, answer);
  }
  return answer;
}

/** Forget what the servers answered: for a test. */
export function forgetJupyterRooms(): void {
  asked.clear();
}

/** A notebook's room, or why it has none. */
export type RoomAnswer =
  | { room: NotebookRoom; noRoom?: undefined }
  | { room?: undefined; noRoom: string };

/** The room of a notebook of the served directory, on the host's Jupyter server. */
export async function directoryNotebookRoom(
  path: string,
  jupyter: { url: string; token: string } | undefined
): Promise<RoomAnswer> {
  if (!jupyter) {
    return { noRoom: NO_ROOM.noServer };
  }
  const rooms = await jupyterRooms(jupyter);
  if (rooms === 'rooms') {
    return { room: { kind: 'jupyter', path } };
  }
  return { noRoom: rooms === 'none' ? NO_ROOM.noRooms : NO_ROOM.unreachable };
}

/** The room of a notebook of a space, in the cloud that keeps it. */
export function spaceNotebookRoom(
  artifact: { id: string; source: string },
  collaboration: NotebooksCollaboration | undefined
): RoomAnswer {
  if (artifact.source !== 'datalayer') {
    return { noRoom: NO_ROOM.foreign };
  }
  if (!collaboration?.user() || !collaboration.datalayer()) {
    return { noRoom: NO_ROOM.noCloud };
  }
  return { room: { kind: 'datalayer', documentId: artifact.id } };
}
