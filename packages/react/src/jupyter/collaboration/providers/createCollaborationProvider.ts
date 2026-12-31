/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { ICollaborationProvider } from '../ICollaborationProvider';
import {
  JupyterCollaborationProvider,
  type IJupyterCollaborationConfig,
} from './JupyterCollaborationProvider';
import {
  LoroCollaborationProvider,
  type ILoroCollaborationConfig,
} from './LoroCollaborationProvider';

/**
 * What a notebook's shared document is kept in
 *
 * - `loro`: a Loro room — a Jupyter server running `jupyter-server-nbmodel`
 *   with its Loro backend, or a room of the Datalayer cloud
 * - `yjs`: a Yjs room of `jupyter-collaboration`
 */
export type CollaborationBackend = 'loro' | 'yjs';

export const DEFAULT_COLLABORATION_BACKEND: CollaborationBackend = 'loro';

export type ICollaborationProviderOptions =
  | ({ backend?: 'loro' } & ILoroCollaborationConfig)
  | ({ backend: 'yjs' } & IJupyterCollaborationConfig);

/**
 * Create the collaboration provider of a backend: Loro unless `yjs` is asked
 */
export function createCollaborationProvider(
  options: ICollaborationProviderOptions = {}
): ICollaborationProvider {
  const { backend = DEFAULT_COLLABORATION_BACKEND, ...config } = options;
  switch (backend) {
    case 'loro':
      return new LoroCollaborationProvider(config as ILoroCollaborationConfig);
    case 'yjs':
      return new JupyterCollaborationProvider(
        config as IJupyterCollaborationConfig
      );
    default:
      throw new Error(
        `Unknown collaboration backend "${String(backend)}": use "loro" or "yjs".`
      );
  }
}
