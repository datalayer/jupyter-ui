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
 * An example shows read-only, with no kernel: Make a copy writes a copy of it
 * in the directory, which is edited and run. Export and Import sit beside
 * Save (see `NotebookSpecButtons`).
 *
 * A notebook that has a room (see `rooms`) is edited in it, on the same
 * kernel as it would have without: the `Notebook` is given the room's
 * provider in place of the content read, and the room's keeper saves every
 * change, so there is no Save, no "unsaved" and nothing written from here.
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
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  LockIcon,
} from '@primer/octicons-react';
import { Notebook } from '../components/notebook/Notebook';
import { notebookStore } from '../components/notebook/NotebookState';
import { CellSidebarExtension } from '../components/notebook/cell/sidebar/CellSidebarExtension';
import {
  NOTEBOOK_TOOLBAR_ITEM_KEYS,
  NotebookToolbar,
  type INotebookToolbarProps,
} from '../components/notebook/toolbar/NotebookToolbar';
import { ServiceManagerLess } from '../jupyter/services/ServiceManagerLess';
import { JupyterReactTheme } from '../theme/JupyterReactTheme';
import { NotebookSpecButtons, type SpecMessage } from './NotebookSpecButtons';
import { type NotebookBackend, useNotebookKernel } from './notebookKernel';
import { useNotebookRoomProvider } from './roomProvider';
import {
  baselineOpenNotebook,
  checkOpenNotebookDirty,
  notebookIdOf,
  notebooksStore,
  openAdapter,
  openExample,
  saveOpenNotebook,
  useNotebooksState,
  type JupyterServerConnection,
} from './store';

/** What the toolbar of a notebook in a room leaves out: its room saves it. */
const ROOM_HIDDEN_ITEMS = [
  NOTEBOOK_TOOLBAR_ITEM_KEYS.save,
  'notebook-divider-file',
];

/** The toolbar of a notebook in a room: the notebook's, without Save. */
const RoomNotebookToolbar = (props: INotebookToolbarProps): JSX.Element => (
  <NotebookToolbar {...props} hiddenItems={ROOM_HIDDEN_ITEMS} />
);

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

/**
 * The notebook on a kernel of its own, on its backend: in the browser
 * (Pyodide, by JupyterLite) for a notebook of the directory, on the host's
 * Jupyter server for a notebook of a space. The kernel starts when the
 * notebook opens and is shut down when it leaves.
 */
const NotebookOnKernel = ({
  path,
  backend,
}: {
  path: string;
  backend: NotebookBackend;
}): JSX.Element => {
  const { content, room } = useNotebooksState();
  const { serviceManager, kernel, error } = useNotebookKernel(backend);
  // The notebook's own connection to its room, when it has one.
  const connection = useNotebookRoomProvider(room);
  const extensions = useMemo(() => [new CellSidebarExtension()], []);
  const id = notebookIdOf(path);
  useSaveRequests(id);
  // A notebook in a room has no file of this page to differ from.
  useDirtyTracking(id, Boolean(serviceManager && kernel && content && !room));
  if (error) {
    return <Flash variant="danger">The kernel did not start: {error}</Flash>;
  }
  if (room && !connection.provider) {
    // Never the content read: beside a room, a copy would diverge from it.
    return (
      <Flash variant="danger">
        The room of this notebook was not joined: {connection.error}
      </Flash>
    );
  }
  if (!serviceManager || !kernel || !content) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 4 }}>
        <Spinner size="small" />
        <Text sx={{ color: 'fg.muted' }}>
          {backend.kind === 'browser'
            ? 'Starting a kernel in your browser…'
            : 'Starting a kernel…'}
        </Text>
      </Box>
    );
  }
  return (
    <>
      {connection.error ? (
        <Flash variant="danger" sx={{ mb: 2 }}>
          The room of this notebook: {connection.error}
        </Flash>
      ) : null}
      <Notebook
        // A new notebook is a new editor: the key keeps one path's cells out of another's.
        key={id}
        id={id}
        nbformat={connection.provider ? undefined : content}
        collaborationProvider={connection.provider}
        serviceManager={serviceManager}
        kernel={kernel}
        extensions={extensions}
        Toolbar={connection.provider ? RoomNotebookToolbar : NotebookToolbar}
        height="calc(100dvh - 190px)"
        cellSidebarMargin={120}
      />
    </>
  );
};

/** Where a cell's drag starts: its input prompt. */
const PROMPT = '.jp-InputPrompt';

/**
 * An example as it ships, read-only: no cell edits, adds, deletes or moves,
 * no toolbar, and no kernel, so nothing runs and nothing is saved.
 */
const ExampleNotebook = ({ path }: { path: string }): JSX.Element => {
  const { content } = useNotebooksState();
  // No server is asked: an example is read, never run.
  const serviceManager = useMemo(() => new ServiceManagerLess(), []);
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = holder.current;
    if (!node) {
      return;
    }
    // A cell is dragged by its prompt: on an example, the prompt moves nothing.
    const still = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.(PROMPT)) {
        event.stopPropagation();
      }
    };
    node.addEventListener('mousedown', still, true);
    return () => node.removeEventListener('mousedown', still, true);
  }, [content]);
  if (!content) {
    return <Spinner size="small" />;
  }
  return (
    <Box ref={holder} data-read-only-example={path}>
      <Notebook
        key={notebookIdOf(path)}
        id={notebookIdOf(path)}
        nbformat={content}
        serviceManager={serviceManager}
        readonly
        height="calc(100dvh - 190px)"
      />
    </Box>
  );
};

/** Make a copy of the open example in the directory, and open the copy. */
const copyExample = (name: string): void => {
  void openExample(name).catch(error =>
    notebooksStore.setState({
      openError: String((error as Error).message ?? error),
    })
  );
};

/** The backend of every notebook of the directory: the browser. */
const BROWSER: NotebookBackend = { kind: 'browser' };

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
        backend={{
          kind: 'server',
          url: jupyter.url,
          token: jupyter.token,
          kernelName: available ? wanted : byDefault,
        }}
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
    examples,
    space,
    example,
    room,
  } = useNotebooksState();
  useSaveShortcut();
  const [specMessage, setSpecMessage] = useState<SpecMessage>();
  // Another notebook: what the buttons said was about the last one.
  useEffect(() => setSpecMessage(undefined), [path]);
  const colorMode = useThemeStore(state => state.colorMode);
  const systemMode = useSystemColorMode();
  const entry = example
    ? examples.find(each => each.path === example)
    : entries.find(each => each.path === path);
  const name = space?.title ?? path.split('/').at(-1) ?? path;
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
          {example ? (
            <Text
              sx={{
                fontSize: 0,
                color: 'fg.muted',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <LockIcon size={12} /> An example, read-only: make a copy to edit
              and run it.
            </Text>
          ) : space && room ? (
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
              From {space.name}: edited in its room, which saves every change.
            </Text>
          ) : space ? (
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
              {space.saves
                ? `From ${space.name}: Save writes it back to the space.`
                : `A copy from ${space.name}: changes stay in this page.`}
            </Text>
          ) : (
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
              <Text sx={{ fontFamily: 'mono' }}>{path}</Text> · runs in your
              browser
              {room
                ? ' · edited in its room on the Jupyter server, which saves every change'
                : null}
            </Text>
          )}
        </Box>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            flexWrap: 'wrap',
          }}
        >
          <NotebookSpecButtons
            name={name}
            readOnly={Boolean(example)}
            onMessage={setSpecMessage}
          />
          {room ? (
            <Text
              data-notebook-room={room.kind}
              sx={{
                fontSize: 0,
                color: 'fg.muted',
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              <CheckIcon size={12} /> Saved by its room
            </Text>
          ) : dirty && !saving ? (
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
          {example ? (
            <Button
              variant="primary"
              leadingVisual={CopyIcon}
              onClick={() => copyExample(example)}
            >
              Make a copy
            </Button>
          ) : room ? null : (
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
          )}
        </Box>
      </Box>
      {openError ? <Flash variant="danger">{openError}</Flash> : null}
      {saveError ? <Flash variant="danger">{saveError}</Flash> : null}
      {specMessage ? (
        <Flash variant={specMessage.variant}>{specMessage.text}</Flash>
      ) : null}
      {example ? (
        <JupyterReactTheme
          colormode={colorMode === 'auto' ? systemMode : colorMode}
          useBaseStyles={false}
          backgroundColor="transparent"
        >
          <ExampleNotebook path={path} />
        </JupyterReactTheme>
      ) : space === undefined ? (
        // A notebook of the served directory: its kernel is in the browser.
        <JupyterReactTheme
          colormode={colorMode === 'auto' ? systemMode : colorMode}
          useBaseStyles={false}
          backgroundColor="transparent"
        >
          <NotebookOnKernel key={path} path={path} backend={BROWSER} />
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
          kernel to run on. Start it with <code>jupyter-react server</code>,
          which starts one.
        </Flash>
      )}
    </Box>
  );
};
