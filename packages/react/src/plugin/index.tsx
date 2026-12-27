/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * `@datalayer/jupyter-react/plugin` — the notebooks of a directory, as a
 * Reactor plugin.
 *
 * It lists the notebooks the notebooks API serves (`jupyter-react server`'s
 * `/notebooks`), opens one in jupyter-react's `Notebook` on a kernel of the
 * Jupyter server the host names, and saves it back. Its commands — find,
 * open, create, save, and the notebook tools of `@datalayer/jupyter-react/tools`
 * run on the open notebook — are contributed to the reactor's `AgentTools`
 * point, so an agent mounted beside it (agent-runtimes' page agent) works on
 * the notebook with no tool of its own.
 *
 * It opens the notebooks of the reader's spaces too: it contributes an opener
 * for `notebook` artifacts to the reactor's `ArtifactOpeners` point, which
 * the spaces plugin hands an artifact to; Save writes such a notebook back to
 * its space.
 *
 * A notebook that has a room is edited in it, with others: the room of the
 * host's Jupyter server (`jupyter-server-nbmodel`) for a notebook of the
 * directory, the Datalayer cloud's for a notebook of a space, once the host
 * says who is signed in (`collaboration`). The same notebook is then shown
 * beside itself, on a second connection to its room, by `SplitView` and
 * `NotebookSecondPane`.
 *
 * ```ts
 * configurePlugin(NotebooksPlugin, {
 *   backendUrl: window.location.origin,
 *   jupyter: { url, token },
 * });
 * ```
 *
 * @module plugin
 */

import type { JSX } from 'react';
import {
  AgentTools,
  ArtifactOpeners,
  contribution,
  definePlugin,
  type ArtifactOpener,
} from '@datalayer/reactor';
import type { ReactorReactOutput } from '@datalayer/reactor/react';
import { NOTEBOOKS_AGENT_TOOLS, NOTEBOOKS_TOOLS_NAME } from './agentTools';
import { registerNotebookCommands } from './commands';
import { NotebooksSidebar } from './NotebooksList';
import { NotebooksView } from './NotebooksView';
import { ShellView } from './points';
import type { NotebooksCollaboration } from './rooms';
import {
  configureNotebooks,
  loadNotebooks,
  openSpaceNotebook,
  type JupyterServerConnection,
} from './store';

export const NOTEBOOKS_PLUGIN_NAME = '@datalayer/jupyter-react/plugin';

/** What the notebooks plugin opens of a space: its notebooks, saved back to it. */
export const NOTEBOOKS_ARTIFACT_OPENER: ArtifactOpener = {
  types: ['notebook'],
  label: 'Open in Notebooks',
  octicon: 'book',
  open: openSpaceNotebook,
};

export type NotebooksPluginConfig = {
  /** Where the list of notebooks renders, beside the page. */
  listSlot: string;
  /** Where the open notebook (or, with none open, the cards) renders. */
  slot: string;
  /** The host serving `/notebooks`. */
  backendUrl?: string;
  /** The Jupyter server the cells run on. Without one, a notebook opens with no kernel. */
  jupyter?: JupyterServerConnection;
  /** Who is signed in on the host's page: joins the rooms as them, and opens the rooms of their spaces. */
  collaboration?: NotebooksCollaboration;
  /** Whether to contribute a "Notebooks" view to the shell's selector. */
  shellView: boolean;
  shellViewOrder: number;
};

export const NotebooksPlugin = definePlugin<
  NotebooksPluginConfig,
  unknown,
  ReactorReactOutput
>({
  name: NOTEBOOKS_PLUGIN_NAME,
  version: '1.0.0',
  displayName: 'Notebooks',
  description:
    'The Jupyter notebooks of a directory: list them, open one, edit and run it.',
  octicon: 'book',
  emoji: '\u{1F4D3}',
  config: {
    listSlot: 'sidebar',
    slot: 'main',
    backendUrl: undefined,
    jupyter: undefined,
    collaboration: undefined,
    shellView: true,
    shellViewOrder: 40,
  },
  contributes: [
    contribution(AgentTools, NOTEBOOKS_AGENT_TOOLS, {
      id: NOTEBOOKS_TOOLS_NAME,
    }),
    // The notebooks of a space, opened here: see `openSpaceNotebook`.
    contribution(ArtifactOpeners, NOTEBOOKS_ARTIFACT_OPENER, {
      id: 'notebooks',
    }),
  ],
  register: ({ registerCommand }) => registerNotebookCommands(registerCommand),
  build: ({ config, contribute }) => {
    if (config.shellView) {
      contribute(
        ShellView,
        { id: 'notebooks', title: 'Notebooks', order: config.shellViewOrder },
        { id: 'notebooks-view' }
      );
    }
    configureNotebooks({
      backendUrl: config.backendUrl,
      jupyter: config.jupyter,
      collaboration: config.collaboration,
    });
    // Unawaited: the list renders empty and fills, and says it when it cannot.
    void loadNotebooks().catch(() => undefined);
    return {
      components: [
        {
          id: 'notebooks-list',
          slot: config.listSlot,
          Component: NotebooksSidebar as () => JSX.Element,
        },
        {
          id: 'notebooks-view',
          slot: config.slot,
          Component: NotebooksView as () => JSX.Element,
        },
      ],
    };
  },
});

export {
  NOTEBOOKS_AGENT_TOOLS,
  NOTEBOOKS_COMMANDS,
  notebookToolCommandOf,
} from './agentTools';
export { registerNotebookCommands } from './commands';
export { NotebooksList, NotebooksSidebar } from './NotebooksList';
export { NotebooksView } from './NotebooksView';
export { NotebookWorkspace } from './NotebookWorkspace';
export { NotebookSecondPane } from './NotebookSecondPane';
export {
  createNotebookRoomProvider,
  useNotebookRoomProvider,
  type NotebookRoomConnection,
  type NotebookRoomProviderOptions,
} from './roomProvider';
export {
  NO_ROOM,
  type DatalayerCloud,
  type NotebookRoom,
  type NotebooksCollaboration,
} from './rooms';
export {
  SplitView,
  SplitViewToggle,
  type SplitViewProps,
  type SplitViewToggleProps,
} from './SplitView';
export * from './splitViewState';
export { ShellView } from './points';
export * from './store';
export default NotebooksPlugin;
