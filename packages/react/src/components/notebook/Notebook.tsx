/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { JSX } from 'react';
import type { JupyterVariant } from '../../jupyter/variant';
import React, { useEffect, useState } from 'react';
import { createGlobalStyle } from 'styled-components';
import type { INotebookContent } from '@jupyterlab/nbformat';
import type {
  ICompletionProvider,
  IInlineCompletionProvider,
} from '@jupyterlab/completer';
import type { IEditorExtensionFactory } from '@jupyterlab/codemirror';
import type { NotebookModel } from '@jupyterlab/notebook';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import type { ServiceManager } from '@jupyterlab/services';
import type { CommandRegistry } from '@lumino/commands';
import { Box } from '@datalayer/primer-addons';
import { LoroNotebook } from '@datalayer/nbmodel/jupyter';
import { ICollaborationProvider, Kernel } from '../../jupyter';
import type { OnSessionConnection } from '../../state';
import { useKernelId, useNotebookModel, NotebookBase } from './NotebookBase';
import { NotebookSkeleton } from './NotebookSkeleton';
import type { NotebookExtension } from './NotebookExtensions';
import type { INotebookToolbarProps } from './toolbar';

import './Notebook.css';

const GlobalStyle = createGlobalStyle<any>`
  .dla-Box-Notebook .jp-Cell .dla-CellSidebar-Container {
    display: none;
  }
  .dla-Box-Notebook .jp-Cell.jp-mod-active .dla-CellSidebar-Container {
    display: block;
  }
`;

/**
 * Simple notebook component properties
 */
export interface INotebookProps {
  /**
   * Collaboration provider instance.
   */
  collaborationProvider?: ICollaborationProvider;
  /**
   * Custom command registry.
   *
   * Note:
   * Providing it allows to command the component from an higher level.
   */
  commands?: CommandRegistry;
  /**
   * Notebook extensions.
   */
  extensions?: NotebookExtension[];
  /**
   * Notebook ID.
   */
  id: string;
  /**
   * Kernel to connect to.
   */
  kernel?: Kernel;
  /**
   * Kernel ID to connect to.
   */
  kernelId?: string;
  /**
   * Notebook initial content.
   */
  nbformat?: INotebookContent;
  /**
   * Notebook file path.
   */
  path?: string;
  /**
   * Whether the path names a session of this notebook, never a file of it —
   * for a host that holds the document itself. See `INotebookBaseProps`.
   */
  sessionOnly?: boolean;
  /**
   * Whether the notebook is read-only or not.
   */
  readonly?: boolean;
  /**
   * A registered variant (see `registerVariant`) makes the notebook
   * reactive: running a cell re-runs the cells that depend on what it
   * defines, in dependency order, through the variant's dataflow graph kept
   * in the kernel. `jupyter` by default.
   */
  variant?: JupyterVariant;
  /**
   * Additional CodeMirror extensions for the cell editors, such as a
   * highlight style or a keymap. They are registered after the default
   * extensions; each factory needs a `name` no default extension uses.
   *
   * Keep the array reference stable between renders (`useMemo`): a new one
   * rebuilds the editor services.
   */
  editorExtensions?: IEditorExtensionFactory[];
  /**
   * Additional cell output renderers.
   */
  renderers?: IRenderMime.IRendererFactory[];
  /**
   * Jupyter service manager.
   */
  serviceManager: ServiceManager.IManager;
  /**
   * Whether to start a default kernel or not.
   */
  startDefaultKernel?: boolean;
  /**
   * React toolbar component factory.
   */
  Toolbar?: React.JSXElementConstructor<INotebookToolbarProps>;
  /**
   * URL to fetch the notebook content from.
   */
  url?: string;
  /**
   * Margin in pixels on the right side of cells.
   *
   * This is typically needed when cell sidebar is injected as extension.
   */
  cellSidebarMargin?: number;
  /**
   * CSS height of the component.
   */
  height?: string;
  /**
   * CSS max-height of the component.
   */
  maxHeight?: string;
  /**
   * Callback on notebook model changed.
   */
  onNotebookModelChanged?: (model: NotebookModel | null) => void;
  /**
   * Callback on session connection changed.
   */
  onSessionConnection?: OnSessionConnection;
  /**
   * Custom inline completion providers.
   *
   * Platform-specific providers can be injected here (e.g., VS Code LLM, custom AI models).
   */
  inlineProviders?: IInlineCompletionProvider[];
  /**
   * Custom Tab completion providers for dropdown menu.
   *
   * These providers are used for traditional dropdown completions (triggered by Tab key).
   * Platform-specific providers can be injected here (e.g., LSP servers).
   */
  providers?: ICompletionProvider[];
}

/**
 * Simple notebook component without adapter and stores.
 *
 * Notes:
 * - You must provide the appropriate service manager
 * - You can specify the kernel id to use; if it is not defined or empty and startDefaultKernel is true, a new kernel will be started.
 */
export function Notebook(
  props: React.PropsWithChildren<INotebookProps>
): JSX.Element {
  const {
    Toolbar,
    cellSidebarMargin = 120,
    children,
    collaborationProvider,
    commands,
    extensions,
    height = '100vh',
    id,
    inlineProviders,
    kernel,
    maxHeight = '100vh',
    nbformat,
    onNotebookModelChanged,
    onSessionConnection,
    path,
    providers,
    readonly = false,
    renderers,
    editorExtensions,
    serviceManager,
    startDefaultKernel = false,
    url,
    variant,
  } = props;

  const [isLoading, setIsLoading] = useState(true);

  /*
   * Whether the document has its content from its source.
   *
   * A local model has it the moment it exists. A shared one is connected
   * first and synced later, and between the two it has no cells: the panel
   * below must not take that for an empty notebook. The provider says when
   * the room has synced; a provider that was already connected when this
   * mounted synced on an earlier mount.
   */
  const [synced, setSynced] = useState(
    () => !collaborationProvider || collaborationProvider.isConnected
  );
  useEffect(() => {
    if (!collaborationProvider) {
      setSynced(true);
      return;
    }
    setSynced(collaborationProvider.isConnected);
    const onSync = (_: unknown, isSynced: boolean) => {
      if (isSynced) {
        setSynced(true);
      }
    };
    const { syncStateChanged } = collaborationProvider.events;
    syncStateChanged.connect(onSync);
    return () => {
      syncStateChanged.disconnect(onSync);
    };
  }, [collaborationProvider]);

  const kernelId = useKernelId({
    kernel,
    kernels: serviceManager.kernels,
    requestedKernelId: props.kernelId,
    startDefaultKernel,
  });

  const model = useNotebookModel({
    collaborationProvider,
    nbformat,
    readonly,
    url,
    path,
    serviceManager,
    id,
  });

  useEffect(() => {
    if (model) {
      setIsLoading(false);
    }
    onNotebookModelChanged?.(model);
  }, [model, onNotebookModelChanged]);

  useEffect(() => {
    // Not every service manager carries a user manager: the services of a
    // remote code sandbox are built from the kernels, the sessions and the
    // contents of one pod, and nothing identifies a user there. The identity
    // on the cursors is then left to whoever owns the collaboration session.
    const users = serviceManager.user;
    if (!users) {
      return;
    }
    // A Loro room is joined as a user: its provider names it and follows it.
    if (model?.sharedModel instanceof LoroNotebook) {
      return;
    }
    // Set user identity if collaborating using Jupyter collaboration
    const setUserIdentity = () => {
      if (collaborationProvider && model) {
        // Yjs details are hidden from the interface
        (model.sharedModel as any).awareness.setLocalStateField(
          'user',
          users.identity
        );
      }
    };
    setUserIdentity();
    users.userChanged.connect(setUserIdentity);
    return () => {
      users.userChanged.disconnect(setUserIdentity);
    };
  }, [collaborationProvider, model, serviceManager]);

  return isLoading ? (
    // The notebook's own shape, not a wheel: the cells are what is coming.
    <NotebookSkeleton key="notebook-loader" />
  ) : (
    <Box
      style={{ height, width: '100%', position: 'relative' }}
      id="dla-Jupyter-Notebook"
    >
      {Toolbar && <Toolbar notebookId={id} />}
      <Box
        className="dla-Box-Notebook"
        sx={{
          height,
          maxHeight,
          width: '100%',
          overflowY: 'hidden',
          '& .datalayer-NotebookPanel-header': {
            minHeight: '50px',
          },
          '& .jp-Notebook': {
            flex: '1 1 auto !important',
            height: '100%',
            overflowY: 'hidden',
          },
          '& .jp-NotebookPanel': {
            //            height: '100% !important',
            //            width: '100% !important',
          },
          '& .jp-Toolbar': {
            display: 'none',
            zIndex: 0,
          },
          '& .jp-Toolbar .jp-HTMLSelect.jp-DefaultStyle select': {
            fontSize: '14px',
          },
          '& .jp-Toolbar > .jp-Toolbar-responsive-opener': {
            display: 'none',
          },
          '& .jp-Toolbar-kernelName': {
            display: 'none',
          },
          '& .jp-Cell': {
            width: `calc(100% - ${cellSidebarMargin}px)`,
          },
          '& .jp-Notebook-footer': {
            width: `calc(100% - ${cellSidebarMargin + 82}px)`,
          },
          '& .jp-CodeMirrorEditor': {
            cursor: 'text !important',
          },
          '.dla-Box-Notebook': {
            position: 'relative',
          },
        }}
      >
        {children}
        <GlobalStyle />
        {model && serviceManager && (
          <NotebookBase
            commands={commands}
            id={id}
            extensions={extensions}
            inlineProviders={inlineProviders}
            providers={providers}
            kernelId={kernelId}
            model={model}
            synced={synced}
            path={path}
            sessionOnly={props.sessionOnly}
            renderers={renderers}
            editorExtensions={editorExtensions}
            serviceManager={serviceManager}
            onSessionConnection={onSessionConnection}
            variant={variant}
          />
        )}
      </Box>
    </Box>
  );
}
