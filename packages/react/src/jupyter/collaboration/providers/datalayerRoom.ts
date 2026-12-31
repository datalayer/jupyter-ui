/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { doorRoom } from '@datalayer/loro-sync/jupyter';
import type { LoroRoomResolver } from './LoroCollaborationProvider';

/**
 * Where the Datalayer cloud says the room of a notebook is
 */
export const DATALAYER_NOTEBOOK_DOOR_PATH = '/api/spacer/v1/sync/notebook';

export interface IDatalayerRoomOptions {
  /**
   * The URL of the Datalayer cloud, `https://<host>`
   */
  runUrl: string;
  /**
   * The user's token, or what gives it: asked each time the door is
   */
  token: string | (() => string | Promise<string>);
  /**
   * How the door is asked. Default: `fetch`
   */
  fetch?: typeof fetch;
}

/** A URL without the slashes it ends with, read in one pass. */
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47) {
    end--;
  }
  return url.slice(0, end);
}

/**
 * The room of a notebook of the Datalayer cloud
 *
 * The notebook's identifier is the `id` of the `Notebook` component. The
 * door (`GET /api/spacer/v1/sync/notebook/{id}`) answers where the room is,
 * a token for it and what the user may do in it: a notebook the user may
 * only view opens read-only. The door is asked again for a token at each
 * reconnection.
 */
export function datalayerRoom(
  options: IDatalayerRoomOptions
): LoroRoomResolver {
  const request = options.fetch ?? ((url, init) => fetch(url, init));
  return ({ documentId }) => {
    const doorUrl = `${withoutTrailingSlashes(options.runUrl)}${DATALAYER_NOTEBOOK_DOOR_PATH}/${encodeURIComponent(documentId)}`;
    return doorRoom({
      doorUrl,
      id: documentId,
      fetchDoor: async url => {
        const token =
          typeof options.token === 'function'
            ? await options.token()
            : options.token;
        const response = await request(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          throw new Error(
            `The notebook ${documentId} cannot be opened for collaboration (${response.status}).`
          );
        }
        return response.json();
      },
    })();
  };
}
