/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open notebook: jupyter-react's `Notebook`, with Save writing it back
 * through the notebooks API. A notebook of the served directory runs on a
 * kernel in the browser (Pyodide): nothing it runs reaches the machine. A
 * notebook of a space runs on a kernel of the Jupyter server the host names.
 *
 * The toolbar's own Save (and the notebook's save command) asks the notebook
 * store for a save; this view answers that request by writing the file, so
 * there is one way a notebook reaches the disk.
 *
 * @module plugin/NotebookWorkspace
 */

import type { JSX } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  baselineOpenNotebook,
  checkOpenNotebookDirty,
  notebookIdOf,
  openAdapter,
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

/**
 * Whether the editor holds what its file does not. Once its model has loaded
 * and settled, what it holds is taken as the file's; from there each change
 * of its content (a cell typed, an output arrived) is compared with it.
 */
const useDirtyTracking = (id: string, loaded: boolean): void => {
  useEffect(() => {
    if (!loaded) {
      return;
    }
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attach = () => {
      const model = notebookStore.getState().notebooks.get(id)?.adapter?.model;
      if (!model) {
        timer = setTimeout(attach, 200);
        return;
      }
      // Settled: loading a notebook changes its model a few times.
      timer = setTimeout(() => {
        baselineOpenNotebook();
        let pending: ReturnType<typeof setTimeout> | undefined;
        const changed = () => {
          clearTimeout(pending);
          pending = setTimeout(checkOpenNotebookDirty, 250);
        };
        model.contentChanged.connect(changed);
        stop = () => {
          clearTimeout(pending);
          model.contentChanged.disconnect(changed);
        };
      }, 1500);
    };
    attach();
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [id, loaded]);
};

/** Ctrl+S or Cmd+S anywhere in the workspace writes the notebook's file. */
const useSaveShortcut = (): void => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (openAdapter()?.model) {
          void saveOpenNotebook().catch(() => undefined);
        }
      }
    };
    // Captured: before the editor, and before the browser's own "save page".
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
};

/** The kernels the Jupyter server can start, by name; undefined until read. */
const useKernelNames = (
  jupyter: JupyterServerConnection
): { names?: string[]; byDefault?: string } => {
  const [specs, setSpecs] = useState<{ names?: string[]; byDefault?: string }>(
    {}
  );
  useEffect(() => {
    let current = true;
    fetch(`${jupyter.url.replace(/\/+$/, '')}/api/kernelspecs`, {
      headers: { Authorization: `token ${jupyter.token}` },
    })
      .then(response => (response.ok ? response.json() : Promise.reject()))
      .then((body: { default?: string; kernelspecs?: object }) => {
        if (current) {
          setSpecs({
            names: Object.keys(body.kernelspecs ?? {}),
            byDefault: body.default,
          });
        }
      })
      .catch(() => {
        // Unread: the notebook runs on the server's default kernel.
        if (current) {
          setSpecs({ names: [] });
        }
      });
    return () => {
      current = false;
    };
  }, [jupyter.url, jupyter.token]);
  return specs;
};

const NotebookOnKernel = ({
  path,
  jupyter,
  kernelName,
}: {
  path: string;
  jupyter: JupyterServerConnection;
  /** The kernel the notebook runs on; the server's default when undefined. */
  kernelName?: string;
}): JSX.Element => {
  const { content } = useNotebooksState();
  const { serviceManager, defaultKernel } = useJupyter({
    jupyterServerUrl: jupyter.url,
    jupyterServerToken: jupyter.token,
    startDefaultKernel: true,
    ...(kernelName ? { defaultKernelName: kernelName } : {}),
  });
  const extensions = useMemo(() => [new CellSidebarExtension()], []);
  const id = notebookIdOf(path);
  useSaveRequests(id);
  useDirtyTracking(id, Boolean(serviceManager && defaultKernel && content));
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

/**
 * The notebook on a kernel in the browser (Pyodide, by JupyterLite): a kernel
 * of its own for each notebook, started when it opens. No server is asked.
 */
const NotebookInBrowser = ({ path }: { path: string }): JSX.Element => {
  const { content } = useNotebooksState();
  const { serviceManager, defaultKernel } = useJupyter({
    lite: true,
    startDefaultKernel: true,
  });
  const extensions = useMemo(() => [new CellSidebarExtension()], []);
  const id = notebookIdOf(path);
  useSaveRequests(id);
  useDirtyTracking(id, Boolean(serviceManager && defaultKernel && content));
  if (!serviceManager || !defaultKernel || !content) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 4 }}>
        <Spinner size="small" />
        <Text sx={{ color: 'fg.muted' }}>
          Starting a kernel in your browser…
        </Text>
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

/**
 * The notebook on the kernel its metadata asks for (`kernelspec.name`). One
 * the server does not have is said, and the notebook runs on the default.
 */
const NotebookOnItsKernel = ({
  path,
  jupyter,
}: {
  path: string;
  jupyter: JupyterServerConnection;
}): JSX.Element => {
  const { content } = useNotebooksState();
  const { names, byDefault } = useKernelNames(jupyter);
  const asked = (
    content?.metadata as { kernelspec?: { name?: unknown } } | undefined
  )?.kernelspec?.name;
  const wanted = typeof asked === 'string' && asked ? asked : undefined;
  if (!names || !content) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 4 }}>
        <Spinner size="small" />
        <Text sx={{ color: 'fg.muted' }}>Starting a kernel…</Text>
      </Box>
    );
  }
  const available = wanted !== undefined && names.includes(wanted);
  return (
    <>
      {wanted && names.length && !available ? (
        <Flash variant="warning" sx={{ mb: 2 }}>
          This notebook asks for the kernel <code>{wanted}</code>, which is not
          installed here. It runs on <code>{byDefault ?? 'the default'}</code>{' '}
          instead.
        </Flash>
      ) : null}
      <NotebookOnKernel
        // A kernel of its own for each notebook, the one it asks for.
        key={path}
        path={path}
        jupyter={jupyter}
        kernelName={available ? wanted : undefined}
      />
    </>
  );
};

export const NotebookWorkspace = ({ path }: { path: string }): JSX.Element => {
  const {
    jupyter,
    saving,
    savedAt,
    saveError,
    openError,
    dirty,
    entries,
    space,
  } = useNotebooksState();
  useSaveShortcut();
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
            {space?.title ?? entry?.title ?? path.split('/').at(-1)}
          </Text>
          {space ? (
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
              {space.saves
                ? `From ${space.name}: Save writes it back to the space.`
                : `A copy from ${space.name}: changes stay in this page.`}
            </Text>
          ) : (
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
              <Text sx={{ fontFamily: 'mono' }}>{path}</Text> · runs in your
              browser
            </Text>
          )}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {dirty && !saving ? (
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>Unsaved changes</Text>
          ) : savedAt && !saving ? (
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
            disabled={saving || (space !== undefined && !space.saves)}
            onClick={() => void saveOpenNotebook().catch(() => undefined)}
          >
            {saving
              ? 'Saving…'
              : space?.saves
                ? `Save to ${space.name}`
                : 'Save'}
          </Button>
        </Box>
      </Box>
      {openError ? <Flash variant="danger">{openError}</Flash> : null}
      {saveError ? <Flash variant="danger">{saveError}</Flash> : null}
      {space === undefined ? (
        // A notebook of the served directory: its kernel is in the browser.
        <JupyterReactTheme
          colormode={colorMode === 'auto' ? systemMode : colorMode}
          useBaseStyles={false}
          backgroundColor="transparent"
        >
          <NotebookInBrowser key={path} path={path} />
        </JupyterReactTheme>
      ) : jupyter ? (
        <JupyterReactTheme
          colormode={colorMode === 'auto' ? systemMode : colorMode}
          useBaseStyles={false}
          backgroundColor="transparent"
        >
          <NotebookOnItsKernel path={path} jupyter={jupyter} />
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
