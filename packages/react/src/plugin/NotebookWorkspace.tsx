/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open notebook: jupyter-react's `Notebook`, on a kernel of the Jupyter
 * server the host names, with Save writing it back through the notebooks API.
 *
 * The toolbar's own Save (and the notebook's save command) asks the notebook
 * store for a save; this view answers that request by writing the file, so
 * there is one way a notebook reaches the disk.
 *
 * @module plugin/NotebookWorkspace
 */

import type { JSX } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import { Button, Flash, Spinner, Text } from '@primer/react';
import {
  Box,
  useSystemColorMode,
  useThemeStore,
} from '@datalayer/primer-addons';
import { CheckIcon, DownloadIcon } from '@primer/octicons-react';
import { Notebook } from '../components/notebook/Notebook';
import { notebookStore } from '../components/notebook/NotebookState';
import { CellSidebarExtension } from '../components/notebook/cell/sidebar/CellSidebarExtension';
import { NotebookToolbar } from '../components/notebook/toolbar/NotebookToolbar';
import { useJupyter } from '../jupyter/JupyterUse';
import { JupyterReactTheme } from '../theme/JupyterReactTheme';
import {
  notebookIdOf,
  saveOpenNotebook,
  useNotebooksState,
  type JupyterServerConnection,
} from './store';

/** A save the notebook store was asked for, answered by writing the file. */
const useSaveRequests = (id: string): void => {
  const last = useRef<Date | undefined>(
    notebookStore.getState().selectSaveRequest(id)
  );
  useEffect(
    () =>
      notebookStore.subscribe(state => {
        const requested = state.selectSaveRequest(id);
        if (requested && requested !== last.current) {
          last.current = requested;
          void saveOpenNotebook().catch(() => undefined);
        }
      }),
    [id]
  );
};

const NotebookOnKernel = ({
  path,
  jupyter,
}: {
  path: string;
  jupyter: JupyterServerConnection;
}): JSX.Element => {
  const { content } = useNotebooksState();
  const { serviceManager, defaultKernel } = useJupyter({
    jupyterServerUrl: jupyter.url,
    jupyterServerToken: jupyter.token,
    startDefaultKernel: true,
  });
  const extensions = useMemo(() => [new CellSidebarExtension()], []);
  const id = notebookIdOf(path);
  useSaveRequests(id);
  if (!serviceManager || !defaultKernel || !content) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 4 }}>
        <Spinner size="small" />
        <Text sx={{ color: 'fg.muted' }}>Starting a kernel…</Text>
      </Box>
    );
  }
  return (
    <Notebook
      // A new notebook is a new editor: the key keeps one path's cells out of another's.
      key={id}
      id={id}
      nbformat={content}
      serviceManager={serviceManager}
      kernel={defaultKernel}
      extensions={extensions}
      Toolbar={NotebookToolbar}
      height="calc(100dvh - 190px)"
      cellSidebarMargin={120}
    />
  );
};

export const NotebookWorkspace = ({ path }: { path: string }): JSX.Element => {
  const { jupyter, saving, savedAt, saveError, entries } = useNotebooksState();
  const colorMode = useThemeStore(state => state.colorMode);
  const systemMode = useSystemColorMode();
  const entry = entries.find(each => each.path === path);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Text
            as="h1"
            sx={{
              fontSize: 3,
              fontWeight: 'bold',
              m: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {entry?.title ?? path.split('/').at(-1)}
          </Text>
          <Text sx={{ fontSize: 0, color: 'fg.muted', fontFamily: 'mono' }}>
            {path}
          </Text>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {savedAt && !saving ? (
            <Text
              sx={{
                fontSize: 0,
                color: 'fg.muted',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <CheckIcon size={12} /> Saved {savedAt.toLocaleTimeString()}
            </Text>
          ) : null}
          <Button
            variant="primary"
            leadingVisual={DownloadIcon}
            disabled={saving}
            onClick={() => void saveOpenNotebook().catch(() => undefined)}
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </Box>
      </Box>
      {saveError ? <Flash variant="danger">{saveError}</Flash> : null}
      {jupyter ? (
        <JupyterReactTheme
          colormode={colorMode === 'auto' ? systemMode : colorMode}
          useBaseStyles={false}
          backgroundColor="transparent"
        >
          <NotebookOnKernel path={path} jupyter={jupyter} />
        </JupyterReactTheme>
      ) : (
        <Flash variant="warning">
          This page was not given a Jupyter server, so the notebook has no
          kernel to run on. Start it with <code>jupyter-react serve</code>,
          which starts one.
        </Flash>
      )}
    </Box>
  );
};
