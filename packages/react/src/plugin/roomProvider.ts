/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The connection of one `Notebook` to the open notebook's room: a Loro
 * collaboration provider of its own, fixed on the room.
 *
 * Two notebooks of one page on the same room (the split view) are two of
 * these: each has its Loro document, its websocket and its presence, and
 * nothing of one reaches the other but through the room's server. The room
 * is given to the provider itself (the path on the Jupyter server, the
 * notebook's id in the cloud), never read from the `Notebook`'s `id`, so
 * the two components keep ids of their own.
 *
 * The second one joins as the same person under an id of its own
 * (`splitViewUser`): the room then takes the two for two collaborators.
 *
 * @module plugin/roomProvider
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { UUID } from '@lumino/coreutils';
import { collaboratorColor } from '@datalayer/primer-addons';
import { CollaborationStatus } from '../jupyter/collaboration/ICollaborationProvider';
import { datalayerRoom } from '../jupyter/collaboration/providers/datalayerRoom';
import {
  LoroCollaborationProvider,
  type ILoroCollaborationConfig,
} from '../jupyter/collaboration/providers/LoroCollaborationProvider';
import { createServerSettings } from '../jupyter/services/ServiceManagerConfigured';
import type { NotebookRoom, NotebooksCollaboration } from './rooms';
import { splitViewUser, type NotebookRoomUser } from './splitViewState';
import { useNotebooksState, type JupyterServerConnection } from './store';

let visitor: NotebookRoomUser | undefined;

/**
 * Who joins a room of the Jupyter server while nobody is signed in: this
 * page, under an id of its own, so two pages are two people.
 */
const pageVisitor = (): NotebookRoomUser => {
  if (!visitor) {
    const id = `visitor-${UUID.uuid4()}`;
    visitor = { id, name: 'Anonymous', color: collaboratorColor(id) };
  }
  return visitor;
};

export type NotebookRoomProviderOptions = {
  /** The host's Jupyter server: where a `jupyter` room is. */
  jupyter?: JupyterServerConnection;
  /** Who is signed in, and the cloud a `datalayer` room is in. */
  collaboration?: NotebooksCollaboration;
  /** The second connection of the split view: the same person, under an id of its own. */
  second?: boolean;
  /** Options of the room: for a test, its WebSocket class. */
  join?: ILoroCollaborationConfig['join'];
};

/**
 * A provider of its own on a room. Throws, with a sentence a person can
 * read, when the room cannot be joined from this page as it is.
 */
export function createNotebookRoomProvider(
  room: NotebookRoom,
  options: NotebookRoomProviderOptions = {}
): LoroCollaborationProvider {
  const { jupyter, collaboration, second = false, join } = options;
  const person = collaboration?.user();
  if (second && !person) {
    throw new Error(
      'Nobody is signed in: the split view is of the person signed in.'
    );
  }
  if (room.kind === 'jupyter') {
    if (!jupyter) {
      throw new Error(
        'This page was not given a Jupyter server: the room of this notebook cannot be joined.'
      );
    }
    const user = person ?? pageVisitor();
    return new LoroCollaborationProvider({
      path: room.path,
      serverSettings: createServerSettings(jupyter.url, jupyter.token),
      user: second ? splitViewUser(user) : user,
      join,
    });
  }
  const cloud = () => {
    const signedIn = collaboration?.datalayer();
    if (!signedIn) {
      throw new Error(
        'Nobody is signed in to Datalayer: the room of this notebook cannot be joined.'
      );
    }
    return signedIn;
  };
  if (!person) {
    throw new Error(
      'Nobody is signed in to Datalayer: the room of this notebook cannot be joined.'
    );
  }
  const door = datalayerRoom({
    runUrl: cloud().runUrl,
    // Read at each asking of the door: a token renewed since is the one sent.
    token: () => cloud().token,
  });
  return new LoroCollaborationProvider({
    // The room is the notebook's, whichever `Notebook` asks for it.
    room: request => door({ ...request, documentId: room.documentId }),
    user: second ? splitViewUser(person) : person,
    join,
  });
}

const NO_SUBSCRIPTION = () => () => undefined;

/** Who is signed in, as one string: the same until somebody signs in or out, or changes how they show. */
const personKey = (collaboration: NotebooksCollaboration | undefined): string =>
  JSON.stringify(collaboration?.user() ?? null);

export type NotebookRoomConnection = {
  /** What the `Notebook` joins the room with. */
  provider?: LoroCollaborationProvider;
  /** Why the room is not joined, when it is not. */
  error?: string;
};

/**
 * The provider of one `Notebook` on a room, made once for the room and the
 * person, and the room left when the notebook leaves the page (or the room
 * changes). Nothing is made, asked or kept without a room.
 *
 * A person who signs in or out while the notebook is open joins again as
 * who they now are: the notebook is read again from its room.
 */
export function useNotebookRoomProvider(
  room: NotebookRoom | undefined,
  second = false
): NotebookRoomConnection {
  const { jupyter, collaboration } = useNotebooksState();
  const subscribe = collaboration?.subscribe ?? NO_SUBSCRIPTION;
  const person = useSyncExternalStore(subscribe, () =>
    personKey(collaboration)
  );
  const made = useMemo((): NotebookRoomConnection => {
    if (!room) {
      return {};
    }
    try {
      return {
        provider: createNotebookRoomProvider(room, {
          jupyter,
          collaboration,
          second,
        }),
      };
    } catch (error) {
      return { error: String((error as Error).message ?? error) };
    }
    // `person` is who `collaboration.user()` answers: a provider per person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, jupyter, collaboration, second, person]);
  const { provider } = made;
  const [failure, setFailure] = useState<string>();
  useEffect(() => {
    setFailure(undefined);
    if (!provider) {
      return;
    }
    const onError = (_: unknown, reason: Error) => setFailure(reason.message);
    const onStatus = (_: unknown, status: CollaborationStatus) => {
      if (status === CollaborationStatus.Connected) {
        setFailure(undefined);
      }
    };
    const { errorOccurred, statusChanged } = provider.events;
    errorOccurred.connect(onError);
    statusChanged.connect(onStatus);
    return () => {
      errorOccurred.disconnect(onError);
      statusChanged.disconnect(onStatus);
      // The room is left with the notebook: presence withdrawn, connection
      // closed. Not disposed: an effect run twice (a development render) is
      // given the same provider again.
      provider.disconnect();
    };
  }, [provider]);
  return useMemo(
    () => ({ provider, error: made.error ?? failure }),
    [provider, made.error, failure]
  );
}
