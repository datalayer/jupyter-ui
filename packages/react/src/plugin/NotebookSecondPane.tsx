/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The second side of the split view: the open notebook once more, in a
 * `Notebook` of its own, on a connection of its own to the notebook's room.
 *
 * Nothing is shared with the first side but the room's server: this side
 * joins the room for itself (its own Loro document, websocket and presence)
 * and is somebody else in it (`splitViewUser`: the same name, colour and
 * avatar). What is typed on one side reaches the other through the server,
 * with its caret and its selection.
 *
 * It is a view of the room and nothing more: it saves nothing (the room's
 * keeper does), it is not the notebook the commands and the agent's tools
 * work on (an id of its own, `splitViewNotebookId`), and it has no kernel:
 * a cell is run on the first side, and its outputs show here as they reach
 * the room.
 *
 * Mounted while the view is split, and only then: unmounted, its room is
 * left and its presence withdrawn.
 *
 * @module plugin/NotebookSecondPane
 */

import type { JSX } from 'react';
import { useMemo } from 'react';
import { Flash, Text } from '@primer/react';
import {
  Box,
  useSystemColorMode,
  useThemeStore,
} from '@datalayer/primer-addons';
import { Notebook } from '../components/notebook/Notebook';
import {
  NOTEBOOK_TOOLBAR_ITEM_KEYS,
  NotebookToolbar,
  type INotebookToolbarProps,
} from '../components/notebook/toolbar/NotebookToolbar';
import { ServiceManagerLess } from '../jupyter/services/ServiceManagerLess';
import { JupyterReactTheme } from '../theme/JupyterReactTheme';
import { useNotebookRoomProvider } from './roomProvider';
import { splitViewNotebookId } from './splitViewState';
import { notebookIdOf, useNotebooksState } from './store';

/** What this side's toolbar leaves out: it saves nothing and runs nothing. */
const HIDDEN_ITEMS = [
  NOTEBOOK_TOOLBAR_ITEM_KEYS.save,
  'notebook-divider-file',
  NOTEBOOK_TOOLBAR_ITEM_KEYS.run,
  NOTEBOOK_TOOLBAR_ITEM_KEYS.runAll,
  NOTEBOOK_TOOLBAR_ITEM_KEYS.interrupt,
  'notebook-divider-run',
];

const SecondPaneToolbar = (props: INotebookToolbarProps): JSX.Element => (
  <NotebookToolbar
    {...props}
    hiddenItems={HIDDEN_ITEMS}
    ariaLabel="Notebook toolbar, second side"
  />
);

export function NotebookSecondPane(): JSX.Element | null {
  const { open, room } = useNotebooksState();
  // This side's own connection, as the person's second one.
  const connection = useNotebookRoomProvider(room, true);
  // No server is asked: this side has no kernel.
  const serviceManager = useMemo(() => new ServiceManagerLess(), []);
  const colorMode = useThemeStore(state => state.colorMode);
  const systemMode = useSystemColorMode();
  if (!open || !room) {
    return null;
  }
  const id = splitViewNotebookId(notebookIdOf(open));
  return (
    <Box
      data-notebook-second-pane={open}
      sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
    >
      <Text as="p" sx={{ m: 0, fontSize: 1, color: 'fg.muted' }}>
        A second connection to this notebook&apos;s room. Cells run on the first
        side.
      </Text>
      {connection.error ? (
        <Flash variant="danger">
          The room of this notebook: {connection.error}
        </Flash>
      ) : null}
      {connection.provider ? (
        <JupyterReactTheme
          colormode={colorMode === 'auto' ? systemMode : colorMode}
          useBaseStyles={false}
          backgroundColor="transparent"
        >
          <Notebook
            // Another notebook is another editor, as on the first side.
            key={id}
            id={id}
            collaborationProvider={connection.provider}
            serviceManager={serviceManager}
            Toolbar={SecondPaneToolbar}
            height="calc(100dvh - 190px)"
            cellSidebarMargin={0}
          />
        </JupyterReactTheme>
      ) : null}
    </Box>
  );
}

export default NotebookSecondPane;
