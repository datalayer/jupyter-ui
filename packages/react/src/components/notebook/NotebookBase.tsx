/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { JSX } from 'react';
import { DEFAULT_VARIANT, type JupyterVariant } from '../../jupyter/variant';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ISessionContext } from '@jupyterlab/apputils';
import type { Cell, CodeCell, ICellModel } from '@jupyterlab/cells';
import { type IEditorServices } from '@jupyterlab/codeeditor';
import {
  CodeMirrorEditorFactory,
  CodeMirrorMimeTypeService,
  EditorExtensionRegistry,
  EditorLanguageRegistry,
  EditorThemeRegistry,
  type IEditorExtensionFactory,
  ybinding,
} from '@jupyterlab/codemirror';
import {
  Completer,
  CompleterModel,
  CompletionHandler,
  InlineCompleter,
  KernelCompleterProvider,
  ProviderReconciliator,
  type ICompletionProvider,
  type IInlineCompletionProvider,
} from '@jupyterlab/completer';
import { nullTranslator } from '@jupyterlab/translation';
import { PathExt, type IChangedArgs } from '@jupyterlab/coreutils';
import { Context, type DocumentRegistry } from '@jupyterlab/docregistry';
import { rendererFactory as javascriptRendererFactory } from '@jupyterlab/javascript-extension';
import { rendererFactory as jsonRendererFactory } from '@jupyterlab/json-extension';
import type * as nbformat from '@jupyterlab/nbformat';
import type { INotebookContent } from '@jupyterlab/nbformat';
import {
  NotebookModel,
  NotebookModelFactory,
  NotebookPanel,
  NotebookTracker,
  NotebookWidgetFactory,
  StaticNotebook,
  type INotebookModel,
  type Notebook,
} from '@jupyterlab/notebook';
import {
  RenderMimeRegistry,
  standardRendererFactories,
  type IRenderMime,
} from '@jupyterlab/rendermime';
import {
  KernelAPI,
  type Contents,
  type Kernel as JupyterKernel,
  type ServiceManager,
  type Session,
  type SessionManager,
} from '@jupyterlab/services';
import type { ISessionConnection } from '@jupyterlab/services/lib/session/session';
import type { YNotebook, IYText } from '@jupyter/ydoc';
import {
  isLoroCell,
  loroBinding,
  loroCursors,
} from '@datalayer/nbmodel/jupyter';
import { find } from '@lumino/algorithm';
import { CommandRegistry } from '@lumino/commands';
import { JSONExt } from '@lumino/coreutils';
import { DisposableSet } from '@lumino/disposable';
import { Signal } from '@lumino/signaling';
import { Widget } from '@lumino/widgets';
import { Box } from '@datalayer/primer-addons';
import { Banner } from '@primer/react/experimental';
import { EditorView } from 'codemirror';
import * as Y from 'yjs';
import {
  ICollaborationProvider,
  Kernel,
  WIDGET_MIMETYPE,
  WidgetLabRenderer,
  WidgetManager,
} from '../../jupyter';
import { createLatexTypesetter } from '../../jupyter/createLatexTypesetter';
import type { OnSessionConnection } from '../../state';
import { useJupyterReactStore } from '../../state';
import { newUuid, remoteUserCursors } from '../../utils';
import { Lumino } from '../lumino';
import { watchFirstPaint } from './firstPaint';
import { followReadOnly } from './readOnly';
import { NotebookSkeleton } from './NotebookSkeleton';
import { getMarked } from './marked/marked';
import type { NotebookExtension } from './NotebookExtensions';
import { addNotebookCommands, NotebookPanelProvider } from './NotebookCommands';
import { NotebookAdapter } from './NotebookAdapter';
import { notebookStore } from './NotebookState';

const COMPLETER_TIMEOUT_MILLISECONDS = 1000;

const DEFAULT_EXTENSIONS = new Array<NotebookExtension>();

/**
 * Where the sessions of the notebooks that have no file of their own live.
 *
 * A notebook edited without a file — one of a Datalayer space, one built from
 * a model — still needs a session for its kernel, and a session is named by a
 * path. Those paths name nothing on the server: the directory says so.
 */
const EPHEMERAL_NOTEBOOK_DIR = '.datalayer/';

/**
 * The path a notebook that names none falls back to: its own.
 *
 * There was one shared path here — `.datalayer/ping.ipynb` — and every editor
 * without a file of its own used it. The server keeps ONE session per path, so
 * those editors shared a single session: the sandbox of a notebook showed up
 * under the name of the hack, a second notebook assigning a sandbox took the
 * place of the first, and a local notebook asking for a kernel was answered
 * with a session that named a file nobody had opened. Named after the notebook
 * itself, each editor gets a session of its own.
 *
 * @param id Identifier of the notebook, which is its path when it has one
 */
function fallbackNotebookPath(id: string): string {
  // The identifier of a local notebook IS its path; of a notebook of a space,
  // its uid. Either way it names one notebook, and never a directory — and an
  // identifier that already ends in the extension keeps the one it has.
  const stem =
    id.replace(/[/\\]/g, ' ').replace(/\s+/g, ' ').trim() || 'notebook';
  const named = stem.endsWith('.ipynb') ? stem : `${stem}.ipynb`;
  return `${EPHEMERAL_NOTEBOOK_DIR}${named}`;
}

/** Whether a path names a file of the server, or only a session. */
function isEphemeralPath(path: string): boolean {
  return path.startsWith(EPHEMERAL_NOTEBOOK_DIR);
}

function createYText(value: string): Y.Text {
  const text = new Y.Text();
  if (value) {
    text.insert(0, value);
  }
  return text;
}

function createYMapFromRecord(record: Record<string, unknown>): Y.Map<unknown> {
  return new Y.Map(Object.entries(record));
}

function createYOutputMap(output: nbformat.IOutput): Y.Map<any> {
  const copy = JSONExt.deepCopy(output) as any;
  if (copy.output_type === 'stream' && copy.text !== undefined) {
    const { text, ...outputWithoutText } = copy;
    const ytext = new Y.Text();
    // join('') — nbformat multiline text is a list of lines that already
    // carry their newlines; the default join(',') would thread commas
    // through every stream output loaded from disk.
    const normalized = text instanceof Array ? text.join('') : (text as string);
    if (normalized) {
      ytext.insert(0, normalized);
    }
    return new Y.Map([...Object.entries(outputWithoutText), ['text', ytext]]);
  }
  return new Y.Map(Object.entries(copy));
}

function toCellSource(source: nbformat.MultilineString | undefined): string {
  if (source == null) {
    return '';
  }
  return typeof source === 'string' ? source : source.join('');
}

function createCellYModel(
  cell: nbformat.IBaseCell,
  useId: boolean
): Y.Map<any> {
  const ymodel = new Y.Map<any>();
  ymodel.set('cell_type', cell.cell_type);
  ymodel.set('source', createYText(toCellSource(cell.source)));
  ymodel.set(
    'metadata',
    createYMapFromRecord(
      JSONExt.deepCopy(cell.metadata ?? {}) as Record<string, unknown>
    )
  );

  if (useId && (cell as any).id) {
    ymodel.set('id', (cell as any).id);
  }

  if (cell.cell_type === 'code') {
    const codeCell = cell as nbformat.ICodeCell;
    const youtputs = new Y.Array<Y.Map<any>>();
    const outputs = (codeCell.outputs ?? []).map(output =>
      createYOutputMap(output)
    );
    if (outputs.length > 0) {
      youtputs.insert(0, outputs);
    }
    ymodel.set('outputs', youtputs);
    ymodel.set('execution_count', codeCell.execution_count ?? null);
  }

  if (cell.cell_type === 'markdown' || cell.cell_type === 'raw') {
    const attachments = (cell as nbformat.IRawCell | nbformat.IMarkdownCell)
      .attachments;
    if (attachments) {
      ymodel.set(
        'attachments',
        createYMapFromRecord(
          JSONExt.deepCopy(attachments) as Record<string, unknown>
        )
      );
    }
  }

  return ymodel;
}

function populateNotebookModelFromJSON(
  model: NotebookModel,
  content: INotebookContent,
  readonly: boolean
): void {
  const sharedModel = model.sharedModel as unknown as YNotebook & {
    _ycells: Y.Array<Y.Map<any>>;
  };
  const nbformat = content.nbformat ?? 4;
  const nbformatMinor = content.nbformat_minor ?? 5;
  const useId = nbformat === 4 && nbformatMinor >= 5;
  const metadata = JSONExt.deepCopy(content.metadata ?? {});
  delete (metadata as Record<string, unknown>).orig_nbformat;
  const normalizedCells = content.cells.map(cell => ({
    ...cell,
    metadata: {
      ...(cell.metadata ?? {}),
      editable: !readonly,
    },
  }));

  sharedModel.transact(() => {
    sharedModel.nbformat = nbformat;
    sharedModel.nbformat_minor = nbformatMinor;
    sharedModel.metadata = metadata;

    const ycells = sharedModel._ycells;
    ycells.delete(0, ycells.length);

    const next = normalizedCells.map(cell =>
      createCellYModel(cell as nbformat.IBaseCell, useId)
    );
    if (next.length > 0) {
      ycells.insert(0, next);
    }
  });
}

/**
 * Generate settings for inline completion providers.
 * Each provider needs to be explicitly enabled with settings.
 */
function generateInlineProviderSettings(
  providers: IInlineCompletionProvider[] | undefined
): Record<string, any> {
  const settings: Record<string, any> = {};
  if (providers) {
    providers.forEach(provider => {
      const providerSchema = provider.schema?.default as any;
      settings[provider.identifier] = {
        enabled: true,
        debouncerDelay: providerSchema?.debouncerDelay ?? 200,
        timeout: providerSchema?.timeout ?? 15000,
        autoFillInMiddle: true,
      };
    });
  }
  return settings;
}

/**
 * Base notebook component properties
 */
export interface INotebookBaseProps {
  /** A registered variant makes the notebook reactive; `jupyter` by default. */
  variant?: JupyterVariant;
  /**
   * Custom command registry.
   *
   * Note:
   * Providing it allows to command the component from an higher level.
   */
  commands?: CommandRegistry;
  /**
   * Notebook ID
   */
  id?: string;
  /**
   * Notebook extensions
   */
  extensions?: NotebookExtension[];
  /**
   * Kernel ID to connect to
   */
  kernelId?: string;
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
   * Service manager
   */
  serviceManager?: ServiceManager.IManager;
  /**
   * Notebook content model
   */
  model: NotebookModel;
  /**
   * Callback on session connection changed
   */
  onSessionConnection?: OnSessionConnection;
  /**
   * Notebook path
   *
   * Set this only if you use Jupyter Server to fetch
   * and save the content.
   */
  path?: string;
  /**
   * Whether the path names a session of this notebook, never a file of it.
   *
   * A host that holds the document itself — the editor of a local notebook
   * has the context of JupyterLab for that — wants the session named after
   * the notebook without this component reading or writing the file under
   * it, which its own context already does.
   */
  sessionOnly?: boolean;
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
  /**
   * Whether the model has its content from its source.
   *
   * True for a model built here from content; for a shared document, true
   * once its room has synced. Until then a model with no cells is not empty
   * but waiting, and the skeleton stays over the panel. Defaults to true.
   */
  synced?: boolean;
}

/**
 * Base notebook component
 *
 * The notebook model and kernel lifecycle is not handled by
 * this component.
 *
 * Important
 * This component is not connected to any React stores.
 */
export function NotebookBase(props: INotebookBaseProps): JSX.Element {
  const {
    commands,
    extensions = DEFAULT_EXTENSIONS,
    kernelId,
    sessionOnly,
    renderers,
    editorExtensions,
    serviceManager,
    model,
    onSessionConnection,
    synced = true,
    variant = DEFAULT_VARIANT,
  } = props;

  const [isLoading, setIsLoading] = useState(true);
  /*
   * Whether the panel's cells are on screen.
   *
   * `isLoading` ends when the panel exists; the cells render only once the
   * panel is attached, and a shared document's cells only once its room has
   * synced. The skeleton stays over the attached panel until then — see
   * `watchFirstPaint` for the condition.
   */
  const [painted, setPainted] = useState(false);
  /*
   * The ground the notebook paints on: the background the theme around it
   * gave `JupyterReactTheme`, which the store carries for exactly this — so
   * the skeleton over the panel is on the same ground as the cells under it,
   * rather than on JupyterLab's white in a page that is not white.
   */
  const themeBackground = useJupyterReactStore(state => state.backgroundColor);
  const [extensionComponents, setExtensionComponents] = useState(
    new Array<JSX.Element>()
  );
  const [completer, setCompleter] = useState<CompletionHandler | null>(null);
  const [adapter, setAdapter] = useState<NotebookAdapter | null>(null);

  const id = useMemo(() => props.id || newUuid(), [props.id]);
  const path = useMemo(
    () => props.path || fallbackNotebookPath(id),
    [id, props.path]
  );
  const features = useMemo(
    () => new CommonFeatures({ commands, renderers, editorExtensions }),
    [commands, renderers, editorExtensions]
  );
  const contentFactory = useMemo(
    () =>
      new NotebookPanel.ContentFactory({
        editorFactory: features.editorServices.factoryService.newInlineEditor,
      }),
    [features.editorServices.factoryService.newInlineEditor]
  );

  useEffect(() => {
    const completer = new Completer({ model: new CompleterModel() });
    // Dummy widget to initialize
    const widget = new Widget();

    const inlineProvidersSettings = generateInlineProviderSettings(
      props.inlineProviders
    );

    // Use custom providers if provided, otherwise use default KernelCompleterProvider
    const dropdownProviders =
      props.providers && props.providers.length > 0
        ? [new KernelCompleterProvider(), ...props.providers]
        : [new KernelCompleterProvider()];

    const reconciliator = new ProviderReconciliator({
      context: {
        widget,
      },
      providers: dropdownProviders,
      inlineProviders: props.inlineProviders,
      inlineProvidersSettings,
      timeout: COMPLETER_TIMEOUT_MILLISECONDS,
    });

    // Create InlineCompleter widget if inline providers are configured
    let inlineCompleter: InlineCompleter | undefined;
    if (props.inlineProviders && props.inlineProviders.length > 0) {
      const trans = nullTranslator.load('jupyterlab');
      inlineCompleter = new InlineCompleter({
        model: new InlineCompleter.Model(),
        trans,
      });

      // Configure inline completer settings
      const providerSettings: any = {};
      props.inlineProviders?.forEach(provider => {
        providerSettings[provider.identifier] = { enabled: true };
      });

      // Start from the defaults of the installed JupyterLab and override only
      // what this notebook cares about: `IInlineCompleterSettings` gains
      // fields across 4.x — `ghostSyntaxHighlighting` in 4.6 — and every one
      // of them is required, so listing them here breaks on the next release.
      inlineCompleter.configure({
        ...InlineCompleter.defaultSettings,
        showWidget: 'always',
        showShortcuts: true,
        streamingAnimation: 'none',
        suppressIfTabCompleterActive: false,
        minLines: 1,
        maxLines: 10,
        editorResizeDelay: 250,
        reserveSpaceForLongest: false,
        providers: providerSettings,
      });

      Widget.attach(inlineCompleter, document.body);

      // Set up keyboard shortcut for accepting inline completions
      // Tab key should accept the current suggestion OR cancel pending requests
      const handleKeyDown = (event: KeyboardEvent) => {
        if (
          event.key === 'Tab' &&
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey
        ) {
          // Check if there's an active inline completion showing
          if (
            inlineCompleter &&
            inlineCompleter.model &&
            inlineCompleter.current
          ) {
            // Accept the visible suggestion
            event.preventDefault();
            event.stopPropagation();
            inlineCompleter.accept();
            return false;
          } else if (inlineCompleter && inlineCompleter.model) {
            // No visible suggestion but model exists
            // Cancel any pending inline completion requests
            // This allows Tab to invoke dropdown completer instead
            inlineCompleter.model.reset();
            // Let Tab propagate to invoke dropdown completer
          }
        }
        // Escape to reject
        if (event.key === 'Escape') {
          if (
            inlineCompleter &&
            inlineCompleter.model &&
            inlineCompleter.current
          ) {
            event.preventDefault();
            event.stopPropagation();
            inlineCompleter.model.reset();
            return false;
          }
        }
      };

      document.addEventListener('keydown', handleKeyDown, true);

      // Store cleanup function for keyboard handler
      const cleanupKeyboard = () => {
        document.removeEventListener('keydown', handleKeyDown, true);
      };

      // Store the cleanup function on the inlineCompleter for later cleanup
      (inlineCompleter as any)._keyboardCleanup = cleanupKeyboard;
    }

    const handler = new CompletionHandler({
      completer,
      reconciliator,
      inlineCompleter,
    });
    completer.hide();
    Widget.attach(completer, document.body);
    setCompleter(handler);
    return () => {
      // Defer Lumino widget disposal out of React's render cycle to avoid
      // "synchronously unmount a root while React was already rendering".
      queueMicrotask(() => {
        handler.dispose();
        completer.dispose();
        if (inlineCompleter) {
          if ((inlineCompleter as any)._keyboardCleanup) {
            (inlineCompleter as any)._keyboardCleanup();
          }
          inlineCompleter.dispose();
        }
        widget.dispose();
      });
    };
  }, [props.inlineProviders]);

  // Widget factory.
  const [widgetFactory, setWidgetFactory] =
    useState<NotebookWidgetFactory | null>(null);

  useEffect(() => {
    const thisFactory = new NotebookWidgetFactory({
      name: 'Notebook',
      label: 'Notebook',
      modelName: 'notebook',
      fileTypes: ['notebook'],
      defaultFor: ['notebook'],
      preferKernel: true,
      autoStartDefault: false,
      canStartKernel: false,
      shutdownOnClose: false,
      rendermime: features.rendermime,
      contentFactory,
      mimeTypeService: features.editorServices.mimeTypeService,
      notebookConfig: {
        ...StaticNotebook.defaultNotebookConfig,
        // Avoid JL windowing null-cell sizing races that cause repeated
        // estimateWidgetSize crashes and visible editor blinking.
        windowingMode: 'none',
        recordTiming: true,
      },
    });
    setWidgetFactory(thisFactory);
    return () => {
      thisFactory.dispose();
      setWidgetFactory(factory => (factory === thisFactory ? null : factory));
    };
  }, [contentFactory, features]);

  // Panel provider - persists across React re-renders to avoid tracker.currentWidget becoming null
  const panelProvider = useMemo(() => new NotebookPanelProvider(), []);

  // Tracker & commands.
  const [tracker, setTracker] = useState<NotebookTracker | null>(null);
  useEffect(() => {
    const thisTracker = completer
      ? new NotebookTracker({ namespace: id })
      : null;
    const commands = completer
      ? addNotebookCommands(
          features.commands,
          completer,
          thisTracker!,
          panelProvider,
          props.path
        )
      : null;
    setTracker(thisTracker);
    return () => {
      commands?.dispose();
      thisTracker?.dispose();
      setTracker(tracker => (tracker === thisTracker ? null : tracker));
    };
  }, [completer, id, features.commands, props.path, panelProvider]);

  // Context
  const [context, setContext] = useState<Context<NotebookModel> | null>(null);
  // Capture initial kernelId for context creation, but don't recreate context when it changes
  const initialKernelIdRef = useRef(kernelId);
  useEffect(() => {
    // Create context once for the notebook, using the initial kernelId
    // Subsequent kernel changes are handled via changeKernel() API (see useEffect below)
    const factory = new DummyModelFactory(model);
    const thisContext = new Context<NotebookModel>({
      factory,
      manager: serviceManager ?? (new NoServiceManager() as any),
      path,
      kernelPreference: initialKernelIdRef.current
        ? {
            // Use initial kernelId if available (e.g., reopening notebook with selected kernel)
            id: initialKernelIdRef.current,
            shouldStart: false,
            canStart: false,
            autoStartDefault: false,
            shutdownOnDispose: false,
          }
        : {
            // No kernel preference when notebook opens without a kernel
            shouldStart: false,
            canStart: false,
            autoStartDefault: false,
            shutdownOnDispose: false,
          },
    });
    initializeContext(
      thisContext,
      id,
      // Initialization must not trigger revert in case we set up the model
      // content: a path that names no file — one under the ephemeral
      // directory, or one the host declares session-only — is handed over as
      // undefined, which shunts the contents manager.
      !sessionOnly && !isEphemeralPath(path) ? path : undefined,
      onSessionConnection,
      !serviceManager
    );
    setContext(thisContext);
    return () => {
      thisContext.dispose();
      factory.dispose();
      setContext(context => (context === thisContext ? null : context));
    };
  }, [id, serviceManager, model, path]);

  // Set kernel
  useEffect(() => {
    if (!context || !kernelId || context.sessionContext.isDisposed) {
      return;
    }
    /*
     * The session of this path is ADOPTED before its kernel is changed.
     *
     * `changeKernel` changes the kernel of the session the context has —
     * and starts a session when it has none, which is how a notebook ended
     * up with two. A host that runs its own session context for the same
     * document (the editors of Datalayer do) had already created one for
     * this path: this context knew nothing of it, made a second, and both
     * bound the same kernel. Letting go of the sandbox then tore down one
     * of the two and the notebook stayed attached to the other.
     *
     * `initialize` connects to the session already serving the path when
     * there is one, and starts nothing when there is not — the preference
     * of this context forbids it. So the kernel is changed on the one
     * session either way, and a notebook standing alone still gets the one
     * session `changeKernel` creates for it.
     */
    const bind = async () => {
      try {
        if (!context.sessionContext.session) {
          await context.sessionContext.initialize();
        }
        if (context.sessionContext.isDisposed) {
          return;
        }
        await context.sessionContext.changeKernel({ id: kernelId });
      } catch (reason) {
        console.error('Failed to change kernel model.', reason);
      }
    };
    void bind();
  }, [context, kernelId]);

  // Notebook
  const [panel, setPanel] = useState<NotebookPanel | null>(null);
  useEffect(() => {
    let thisPanel: NotebookPanel | null = null;
    let thisAdapter: NotebookAdapter | null = null;
    let widgetsManager: WidgetManager | null = null;
    if (context) {
      thisPanel = widgetFactory?.createNew(context) ?? null;
      if (thisPanel) {
        // Update panel provider with persistent references
        panelProvider.setPanel(thisPanel, context);

        // Create the adapter
        thisAdapter = new NotebookAdapter(
          features.commands,
          thisPanel,
          context,
          variant
        );
        setAdapter(thisAdapter);

        setExtensionComponents(
          extensions.map(extension => {
            extension.init({
              notebookId: id,
              commands: features.commands,
              panel: thisPanel!,
            });
            extension.createNew(thisPanel!, context);
            return extension.component ?? <></>;
          })
        );

        //-- Add ipywidgets renderer
        const notebookRenderers = thisPanel.content.rendermime;
        widgetsManager = new WidgetManager(context, notebookRenderers, {
          saveState: false,
        });
        notebookRenderers.addFactory(
          {
            safe: true,
            mimeTypes: [WIDGET_MIMETYPE],
            defaultRank: 1,
            createRenderer: options =>
              new WidgetLabRenderer(options, widgetsManager!),
          },
          1
        );
        for (const cell of thisPanel.content.widgets) {
          if (cell.model.type === 'code') {
            for (const codecell of (cell as CodeCell).outputArea.widgets) {
              for (const output of Array.from(codecell.children())) {
                if (output instanceof WidgetLabRenderer) {
                  output.manager = widgetsManager;
                }
              }
            }
          }
        }

        setIsLoading(false);
      }
    }
    setPanel(thisPanel);
    if (!thisPanel) {
      setExtensionComponents([]);
      setAdapter(null);
    }

    return () => {
      // Clear panel provider to avoid stale references
      panelProvider.setPanel(null, null);

      // Defer Lumino widget disposal to the next microtask so it runs
      // *after* React finishes the current render/commit cycle.
      // Lumino's Widget.dispose() synchronously walks the widget tree and
      // calls VDOMWidget.onBeforeDetach → ReactDOMRoot.unmount().  When
      // this cleanup runs inside React's passive-effect phase the
      // synchronous unmount races with the in-progress render, producing:
      //   "Attempted to synchronously unmount a root while React was
      //    already rendering."
      queueMicrotask(() => {
        widgetsManager?.dispose();
        if (thisAdapter) {
          thisAdapter.dispose();
        }
        if (thisPanel && !thisPanel.isDisposed) {
          if (thisPanel.content) {
            Signal.clearData(thisPanel.content);
          }
          try {
            // If the panel is still attached to a live DOM parent, detach
            // it before calling dispose(). This prevents Lumino's internal
            // layout disposal from trying to detach child widgets (cells)
            // that are no longer in the document — avoiding the
            // "Widget is not attached" error cascade.
            if (thisPanel.isAttached) {
              Widget.detach(thisPanel);
            }
            thisPanel.dispose();
          } catch (reason) {
            // No-op: widget tree may already be partially torn down.
          }
        }
      });
      setPanel(panel => (panel === thisPanel ? null : panel));
      setAdapter(adapter => (adapter === thisAdapter ? null : adapter));
    };
  }, [context, extensions, features.commands, widgetFactory, panelProvider]);

  // A notebook the model says read-only has read-only cells: a viewer of a
  // shared document, whose cells cannot say it in their metadata.
  useEffect(() => {
    if (!panel) {
      return;
    }
    return followReadOnly(panel);
  }, [panel]);

  // The skeleton stays over the panel until its cells are on screen.
  useEffect(() => {
    setPainted(false);
    if (!panel) {
      return;
    }
    return watchFirstPaint(panel, {
      synced,
      onPainted: () => setPainted(true),
    });
  }, [panel, synced]);

  // Update notebook store when adapter changes
  useEffect(() => {
    if (adapter) {
      const currentNotebooks = notebookStore.getState().notebooks;
      const updatedNotebooks = new Map(currentNotebooks);
      /*
       * The model belongs in the entry as much as the adapter does.
       *
       * `INotebookState` declares it and consumers read it — the collaborators
       * of an editor, a notebook copied to disk, a notebook stating what it
       * runs on. It was only ever written by `changeModel`, which nothing
       * calls, so every one of those reads answered `undefined`. Registered
       * with the adapter it is rebuilt with, which is when it changes.
       */
      updatedNotebooks.set(id, {
        adapter,
        model: adapter.model ?? undefined,
        portals: [],
      });
      notebookStore.getState().setNotebooks(updatedNotebooks);
    } else {
      const currentNotebooks = notebookStore.getState().notebooks;
      if (currentNotebooks.has(id)) {
        const updatedNotebooks = new Map(currentNotebooks);
        updatedNotebooks.delete(id);
        notebookStore.getState().setNotebooks(updatedNotebooks);
      }
    }
  }, [adapter, id]);

  // Propagate kernel status to the notebook store so that toolbar buttons
  // (run, run-all, interrupt, …) can enable/disable themselves reactively.
  useEffect(() => {
    if (!panel) {
      return;
    }
    const sessionContext = panel.context.sessionContext;
    /** Pending asks of the server, cleared with the effect. */
    const serverPolls: ReturnType<typeof setTimeout>[] = [];
    const push = (status?: JupyterKernel.Status) => {
      if (status) {
        notebookStore
          .getState()
          .changeKernelStatus({ id, kernelStatus: status });
      }
    };

    // ISessionContext.statusChanged tracks kernel status across kernel
    // changes — the ordinary channel.
    const onStatusChanged = (
      _: ISessionContext,
      status: JupyterKernel.Status
    ) => {
      push(status);
    };
    sessionContext.statusChanged.connect(onStatusChanged);

    /*
     * The connection itself, as a second witness.
     *
     * The kernel indicator of the toolbar subscribes the kernel connection
     * directly, and some session paths of the Datalayer editors — a code
     * sandbox assigned to a space notebook — do not relay every status
     * change through the session context: the indicator then shows busy
     * while the store still says idle, and the Interrupt button stays
     * disabled with a visibly running kernel. Following the connection here
     * keeps the store on the same source of truth as the indicator,
     * re-hooked whenever the session changes kernels.
     */
    let kernelConnection: JupyterKernel.IKernelConnection | null = null;
    const onKernelStatus = (_: unknown, status: JupyterKernel.Status): void => {
      push(status);
    };
    const hookKernel = () => {
      const connection = sessionContext.session?.kernel ?? null;
      if (connection === kernelConnection) {
        return;
      }
      kernelConnection?.statusChanged.disconnect(onKernelStatus);
      kernelConnection = connection;
      kernelConnection?.statusChanged.connect(onKernelStatus);
      push(kernelConnection?.status);
      /*
       * A page opened while the kernel is mid-execution — a refresh over a
       * long-running cell — has a connection that only learns its status
       * from the NEXT status message, which a kernel deep in a cell may not
       * send for minutes: the connection reports 'unknown' and the
       * Interrupt button stays disabled with a visibly running kernel.
       * The REST model always knows, so seed from it — and only while the
       * connection still says 'unknown', so a live status that arrived in
       * the meantime is never overwritten by this slower answer.
       */
      if (connection) {
        /*
         * Asked again while the connection stays deaf.
         *
         * A kernel says `busy` as a request starts and `idle` as it ends, and
         * nothing in between, so a connection made mid-cell hears nothing at
         * all until that cell finishes. One answer from the server would go
         * stale the moment the cell ends, and the buttons would stay disabled
         * over an idle kernel; asked again, they follow it.
         */
        const followFromServer = () => {
          if (
            kernelConnection !== connection ||
            connection.status !== 'unknown'
          ) {
            return;
          }
          void KernelAPI.getKernelModel(
            connection.id,
            connection.serverSettings
          )
            .then(model => {
              if (
                model?.execution_state &&
                kernelConnection === connection &&
                connection.status === 'unknown'
              ) {
                push(model.execution_state as JupyterKernel.Status);
                serverPolls.push(setTimeout(followFromServer, 5_000));
              }
            })
            .catch(() => undefined);
        };
        followFromServer();
        /*
         * And ask the kernel itself, so the CONNECTION learns its state too.
         *
         * The seeding above tells this store, which the toolbar buttons read;
         * the indicator reads the connection, which stays `unknown` until a
         * status message reaches it. A kernel connected to while it sits idle
         * sends none — the editor reopened on the sandbox it was left on shows
         * "connected" with an unknown state for ever. The reply to this
         * request carries them, which is why JupyterLab sends the same request
         * whenever a connection opens.
         */
        if (connection.status === 'unknown') {
          void Promise.resolve(connection.requestKernelInfo?.()).catch(
            () => undefined
          );
        }
      }
    };
    const onKernelChanged = () => hookKernel();
    sessionContext.kernelChanged.connect(onKernelChanged);
    hookKernel();
    // Also once the session context settles, in case the kernel connection
    // was still being established when this effect ran.
    void sessionContext.ready.then(hookKernel);

    return () => {
      serverPolls.forEach(clearTimeout);
      sessionContext.statusChanged.disconnect(onStatusChanged);
      sessionContext.kernelChanged.disconnect(onKernelChanged);
      kernelConnection?.statusChanged.disconnect(onKernelStatus);
    };
  }, [panel, id]);

  useEffect(() => {
    let isMounted = true;
    let onActiveCellChanged:
      ((notebook: Notebook, cell: Cell<ICellModel> | null) => void) | null =
      null;
    let onSessionChanged:
      | ((
          _: ISessionContext,
          changes: IChangedArgs<
            ISessionConnection | null,
            ISessionConnection | null,
            'session'
          >
        ) => void)
      | null = null;
    if (panel) {
      if (tracker) {
        // Guard: don't add an already-disposed panel to the tracker.
        // This can happen when a stale cleanup effect disposes the panel
        // just before this mount effect runs (React concurrent mode race).
        if (!panel.isDisposed && !tracker.has(panel)) {
          tracker.add(panel).catch(reason => {
            console.error(`Failed to track the notebook panel '${id}'.`);
          });
        }
      }

      if (completer) {
        // Setup the completer here as it requires the panel
        onActiveCellChanged = (
          notebook: Notebook,
          cell: Cell<ICellModel> | null
        ) => {
          if (cell) {
            cell.ready.then(() => {
              completer.editor = cell?.editor;
            });
          }
        };
        onSessionChanged = (
          _: ISessionContext,
          changes: IChangedArgs<
            ISessionConnection | null,
            ISessionConnection | null,
            'session'
          >
        ) => {
          if (!isMounted) {
            return;
          }
          const editor = panel.content.activeCell?.editor;
          const provider = new KernelCompleterProvider();
          const inlineProvidersSettings = generateInlineProviderSettings(
            props.inlineProviders
          );
          // Create a dummy session if none exists to enable inline completions without a kernel
          const sessionForCompletion = changes.newValue || ({} as any);

          // Use custom providers if provided, otherwise use default KernelCompleterProvider
          const dropdownProviders =
            props.providers && props.providers.length > 0
              ? [provider, ...props.providers]
              : [provider];

          const reconciliator = new ProviderReconciliator({
            context: {
              widget: panel,
              editor,
              session: sessionForCompletion,
            },
            providers: dropdownProviders,
            inlineProviders: props.inlineProviders,
            inlineProvidersSettings,
            timeout: COMPLETER_TIMEOUT_MILLISECONDS,
          });

          // Update the inline completer's editor if it exists
          if (completer.inlineCompleter) {
            completer.inlineCompleter.editor = editor;
          }

          completer.editor = editor;
          completer.reconciliator = reconciliator;
        };
        panel.context.sessionContext.sessionChanged.connect(onSessionChanged);
        panel.context.sessionContext.ready.then(() => {
          onSessionChanged?.(panel.context.sessionContext, {
            name: 'session',
            oldValue: null,
            newValue: panel.context.sessionContext.session,
          });
        });
        panel.content.activeCellChanged.connect(onActiveCellChanged);
      }
    }

    return () => {
      isMounted = false;
      // Reset the completer
      if (completer) {
        if (onActiveCellChanged) {
          panel?.content.activeCellChanged.disconnect(onActiveCellChanged);
        }
        if (onSessionChanged) {
          panel?.context.sessionContext.sessionChanged.disconnect(
            onSessionChanged
          );
        }
        completer.editor = null;
        const inlineProvidersSettings = generateInlineProviderSettings(
          props.inlineProviders
        );

        // Use custom providers if provided, otherwise use default KernelCompleterProvider
        const dropdownProviders =
          props.providers && props.providers.length > 0
            ? [new KernelCompleterProvider(), ...props.providers]
            : [new KernelCompleterProvider()];

        completer.reconciliator = new ProviderReconciliator({
          context: {
            widget: new Widget(),
          },
          providers: dropdownProviders,
          inlineProviders: props.inlineProviders,
          inlineProvidersSettings,
          timeout: COMPLETER_TIMEOUT_MILLISECONDS,
        });
      }
    };
  }, [completer, panel, tracker]);

  useEffect(() => {
    const node = panel?.node;
    if (!node) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      /*
       * Only the keys pressed in this notebook.
       *
       * The listener has to be a global one — see below — so it is told
       * apart here: another notebook of the page, a widget of the host
       * application, anything outside this panel keeps its own keys.
       */
      const target = event.target as Node | null;
      if (!target || !node.contains(target)) {
        return;
      }
      features.commands.processKeydownEvent(event);
    };
    /*
     * On the window, in the capture phase, and for a reason.
     *
     * A Lumino command registry claims a keystroke by preventing its default
     * and stopping its propagation, and `processKeydownEvent` bails on an
     * event whose default is already prevented: the first registry to see a
     * keystroke decides what happens to it.
     *
     * Inside JupyterLab there are two of them. The application registers its
     * own listener on `document`, in the capture phase, when it starts — long
     * before this notebook is mounted — and its notebook key bindings are
     * written against `.jp-Notebook`, which is exactly the markup rendered
     * here. It would therefore claim `Shift+Enter` and run it against the
     * notebook *it* tracks, which is not this one, leaving this notebook with
     * a keystroke that does nothing. The match depends on the classes the
     * notebook wears at that moment — focus, edit or command mode — which is
     * why it only happens some of the time.
     *
     * The capture phase reaches the window before the document, so listening
     * there is what puts this notebook first for its own keys. Everything it
     * does not match keeps travelling to the application, which handles it as
     * it always did.
     */
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [features.commands, panel]);

  // Cleanup notebook from store on unmount
  useEffect(() => {
    return () => {
      const currentNotebooks = notebookStore.getState().notebooks;
      if (currentNotebooks.has(id)) {
        const updatedNotebooks = new Map(currentNotebooks);
        updatedNotebooks.delete(id);
        notebookStore.getState().setNotebooks(updatedNotebooks);
      }
    };
  }, [id]);

  return (
    <>
      {extensionComponents.map((extensionComponent, index) => {
        return (
          <Box key={`${extensionComponent}-${index}`}>{extensionComponent}</Box>
        );
      })}
      {isLoading ? (
        // The notebook's own shape, not a wheel: the cells are what is coming.
        <NotebookSkeleton key="notebook-loader" />
      ) : panel ? (
        <Box sx={{ height: '100%', position: 'relative' }}>
          <Lumino id={id} key="notebook-container">
            {panel}
          </Lumino>
          {/*
            Over the panel, not instead of it: the cells render only once the
            widget is in the document, so the panel has to be attached under
            the skeleton for the skeleton to have anything to give way to.
            Opaque, on the notebook's own ground, until `watchFirstPaint`
            says the cells are drawn.
          */}
          {!painted ? (
            <Box
              key="notebook-first-paint"
              sx={{
                position: 'absolute',
                inset: 0,
                zIndex: 1,
                overflow: 'hidden',
                bg: themeBackground ?? 'var(--bgColor-default)',
              }}
            >
              <NotebookSkeleton />
            </Box>
          ) : null}
        </Box>
      ) : (
        <Banner
          key="notebook-error"
          variant="critical"
          description="Unable to create the notebook view."
          hideTitle
          title="Error"
        />
      )}
    </>
  );
}

type IUseKernelIdOptions = {
  /**
   * Kernel to connect to
   */
  kernel?: Kernel;
  /**
   * Kernels manager
   */
  kernels?: JupyterKernel.IManager;
  /**
   * Kernel ID to connect to
   *
   * If the kernel does not exist and `startDefaultKernel` is `true`,
   * another kernel will be started.
   */
  requestedKernelId?: string;
  /**
   * Whether or not to start a default kernel.
   *
   * Default: false
   */
  startDefaultKernel?: boolean;
};

/**
 * Get the kernel ID to connect to.
 *
 * Steps:
 * - Check the requested kernel ID exists
 * - If no kernel found, start a new one if required
 *
 * Note
 * If the hook starts the kernel, it will shut it down when unmounting.
 */
export function useKernelId(
  options: IUseKernelIdOptions | undefined = {}
): string | undefined {
  const {
    kernel,
    kernels,
    requestedKernelId,
    startDefaultKernel = false,
  } = options;

  // Track the kernel prop ID as a string to avoid object reference issues
  const kernelPropId = kernel?.id;

  // Define the kernel to be used.
  // - Check the provided kernel id exists
  // - If no kernel found, start a new one if required
  const [kernelId, setKernelId] = useState<string | undefined>(kernelPropId);
  // Track if we started a connection (to know if we should dispose it)
  const [startedConnection, setStartedConnection] = useState<
    JupyterKernel.IKernelConnection | undefined
  >(undefined);

  useEffect(() => {
    let isMounted = true;

    // If a kernel is provided via props, use its ID
    if (kernelPropId) {
      setKernelId(prev => (prev !== kernelPropId ? kernelPropId : prev));
      return;
    }

    // No kernel provided, check if we need to find or start one
    if (kernels) {
      (async () => {
        let foundKernelId: string | undefined;
        await kernels.ready;

        // Check if requested kernel exists
        if (requestedKernelId) {
          const isRunning = () => {
            for (const model of kernels.running()) {
              if (model.id === requestedKernelId) {
                return true;
              }
            }
            return false;
          };
          // `running()` replays the last poll of the manager, and a manager
          // built for a kernel that was just assigned — the services of a
          // code sandbox, say — has polled nothing yet. Asking the server
          // before concluding that the kernel does not exist is what keeps
          // the notebook from ending up with no kernel at all.
          if (!isRunning()) {
            try {
              await kernels.refreshRunning();
            } catch (reason) {
              console.warn('Failed to list the running kernels.', reason);
            }
          }
          if (isRunning()) {
            foundKernelId = requestedKernelId;
          }
        }

        // Start a new default kernel if none found and one requested.
        if (!foundKernelId && startDefaultKernel && isMounted) {
          // First, try to reuse an existing running kernel (e.g. pre-warmed)
          await kernels.refreshRunning();
          const runningKernels = [...kernels.running()];
          if (runningKernels.length > 0) {
            // Connect to the first running kernel instead of starting a new one
            const connection = kernels.connectTo({ model: runningKernels[0] });
            if (isMounted) {
              foundKernelId = connection.id;
              setKernelId(foundKernelId);
              // Don't track as startedConnection since we didn't create this kernel
            } else {
              connection.dispose();
            }
          } else {
            // No running kernels found, start a new one as fallback
            const connection = await kernels.startNew();
            if (isMounted) {
              foundKernelId = connection.id;
              setKernelId(foundKernelId);
              setStartedConnection(connection);
            } else {
              connection.dispose();
            }
          }
        }

        if (isMounted) {
          setKernelId(prev => (prev !== foundKernelId ? foundKernelId : prev));
        }
      })();
    }

    return () => {
      isMounted = false;
    };
  }, [kernels, kernelPropId, requestedKernelId, startDefaultKernel]);

  // Cleanup: shutdown the kernel we started when component unmounts
  useEffect(() => {
    return () => {
      if (startedConnection) {
        startedConnection
          .shutdown()
          .catch(reason => {
            console.warn(
              `Failed to shutdown kernel '${startedConnection?.id}'.`,
              reason
            );
          })
          .finally(() => {
            startedConnection?.dispose();
          });
      }
    };
  }, [startedConnection]);

  return kernelId;
}

export type IOptions = {
  /**
   * Collaboration provider for the notebook.
   */
  collaborationProvider?: ICollaborationProvider;
  /**
   * Notebook content.
   */
  nbformat?: INotebookContent;
  /**
   * Whether the model is read-only or not.
   *
   * Default: false
   */
  readonly?: boolean;
  /**
   * URL to fetch the notebook content from.
   */
  url?: string;
  /**
   * Path to the notebook file.
   */
  path?: string;
  /**
   * Service manager.
   */
  serviceManager?: ServiceManager.IManager;
  /**
   * Notebook ID.
   */
  id?: string;
};

/**
 * Hook to handle a notebook model.
 *
 * The notebook content may come from 3 sources:
 * - `nbformat`: The notebook content
 * - `url`: A URL to fetch the notebook content from
 * - `collaborationProvider`: A collaboration provider for real-time editing
 *
 * @param options - Configuration options for the notebook model
 * @returns The notebook model or null if not yet initialized
 */
export function useNotebookModel(options: IOptions): NotebookModel | null {
  const {
    collaborationProvider,
    nbformat,
    readonly = false,
    url,
    path,
    serviceManager,
    id,
  } = options;

  // Generate the notebook model
  // There are three posibilities (by priority order):
  // - Connection to a collaborative document
  // - Provided notebook content
  // - Provided URL to fetch notebook content from
  const [model, setModel] = useState<NotebookModel | null>(null);

  useEffect(() => {
    let isMounted = true;
    const disposable = new DisposableSet();

    // Handle new collaboration provider
    if (collaborationProvider && serviceManager && id) {
      const setupCollaboration = async () => {
        try {
          // The provider knows what its backend syncs: a Loro or a Yjs notebook.
          const sharedModel = collaborationProvider.createSharedModel();

          // Connect to the collaboration provider
          await collaborationProvider.connect(sharedModel, id, {
            serviceManager,
            path,
          });

          if (isMounted) {
            const model = new NotebookModel({
              collaborationEnabled: true,
              sharedModel,
            });
            // Read-only when the host says so, or when the room lets this
            // connection view only; followed if the access changes.
            const applyAccess = () => {
              model.readOnly = readonly || collaborationProvider.readOnly;
            };
            applyAccess();
            const { readOnlyChanged } = collaborationProvider.events;
            readOnlyChanged.connect(applyAccess);
            setModel(model);

            disposable.add({
              dispose: () => {
                readOnlyChanged.disconnect(applyAccess);
                collaborationProvider.disconnect();
              },
              get isDisposed() {
                return false;
              },
            });
          } else if (collaborationProvider.getSharedModel() === sharedModel) {
            // Unmounted while connecting: nothing will show this document.
            collaborationProvider.disconnect();
          }
        } catch (error) {
          console.error('Failed to setup collaboration:', error);
        }
      };

      setupCollaboration();
    } else {
      const createModel = (nbformat: INotebookContent | undefined) => {
        const model = new NotebookModel();
        if (nbformat) {
          populateNotebookModelFromJSON(model, nbformat, readonly);
        }
        model.readOnly = readonly;
        setModel(model);
      };

      if (!nbformat && url) {
        loadFromUrl(url).then(nbformat => {
          if (isMounted) {
            createModel(nbformat);
          }
        });
      } else {
        createModel(nbformat);
      }
    }

    return () => {
      isMounted = false;
      disposable.dispose();
    };
  }, [
    collaborationProvider,
    nbformat,
    readonly,
    url,
    path,
    serviceManager,
    id,
  ]);

  return model;
}

async function loadFromUrl(url: string) {
  return fetch(url)
    .then(response => {
      return response.text();
    })
    .then(nb => {
      return JSON.parse(nb);
    });
}

/**
 * Common immutable JupyterLab features required for the notebook panel.
 */
class CommonFeatures {
  protected _commands: CommandRegistry;
  protected _editorServices: IEditorServices;
  protected _rendermime: RenderMimeRegistry;

  constructor(
    options: {
      commands?: CommandRegistry;
      renderers?: IRenderMime.IRendererFactory[];
      editorExtensions?: IEditorExtensionFactory[];
    } = {}
  ) {
    this._commands = options.commands ?? new CommandRegistry();

    const languages = new EditorLanguageRegistry();
    // Register default languages.
    for (const language of EditorLanguageRegistry.getDefaultLanguages()) {
      languages.addLanguage(language);
    }
    // Add Jupyter Markdown flavor here to support code block highlighting.
    languages.addLanguage({
      name: 'ipythongfm',
      mime: 'text/x-ipythongfm',
      load: async () => {
        // TODO: add support for LaTeX.
        const m = await import('@codemirror/lang-markdown');
        return m.markdown({
          codeLanguages: (info: string) => languages.findBest(info) as any,
        });
      },
    });

    const initialFactories = standardRendererFactories
      .filter(factory => factory.mimeTypes[0] !== 'text/javascript')
      .concat([jsonRendererFactory, javascriptRendererFactory])
      .concat(options.renderers ?? []);

    this._rendermime = new RenderMimeRegistry({
      initialFactories,
      latexTypesetter: createLatexTypesetter(),
      markdownParser: getMarked(languages),
    });

    const mimeTypeService = new CodeMirrorMimeTypeService(languages);

    const themes = new EditorThemeRegistry();
    for (const theme of EditorThemeRegistry.getDefaultThemes()) {
      themes.addTheme(theme);
    }

    const editorExtensions = new EditorExtensionRegistry();
    for (const extensionFactory of EditorExtensionRegistry.getDefaultExtensions(
      { themes }
    )) {
      editorExtensions.addExtension(extensionFactory);
    }
    editorExtensions.addExtension({
      name: 'shared-model-binding',
      factory: options => {
        // A Loro cell is bound to its Loro text, any other model to its Yjs text.
        const sharedModel = options.model.sharedModel;
        if (isLoroCell(sharedModel)) {
          return EditorExtensionRegistry.createImmutableExtension(
            loroBinding(sharedModel)
          );
        }
        const ytext = sharedModel as IYText;
        return EditorExtensionRegistry.createImmutableExtension(
          ybinding({
            ytext: ytext.ysource,
            undoManager: ytext.undoManager ?? undefined,
          })
        );
      },
    });
    editorExtensions.addExtension({
      name: 'remote-user-cursors',
      factory(options) {
        const sharedModel = options.model.sharedModel;
        if (isLoroCell(sharedModel)) {
          return EditorExtensionRegistry.createImmutableExtension(
            loroCursors(sharedModel)
          );
        }
        const { awareness, ysource: ytext } = sharedModel as any;
        return EditorExtensionRegistry.createImmutableExtension(
          remoteUserCursors({ awareness, ytext })
        );
      },
    });
    for (const extensionFactory of options.editorExtensions ?? []) {
      editorExtensions.addExtension(extensionFactory);
    }
    // Fix to deal with Content Security Policy
    const nonce = getNonce();
    if (nonce) {
      editorExtensions.addExtension({
        name: 'csp-nonce',
        factory() {
          return EditorExtensionRegistry.createImmutableExtension(
            EditorView.cspNonce.of(nonce)
          );
        },
      });
    }

    const factoryService = new CodeMirrorEditorFactory({
      extensions: editorExtensions,
      languages: languages,
    });
    this._editorServices = {
      factoryService,
      mimeTypeService,
    };
  }

  get commands(): CommandRegistry {
    return this._commands;
  }

  get editorServices(): IEditorServices {
    return this._editorServices;
  }

  get rendermime(): RenderMimeRegistry {
    return this._rendermime;
  }
}

/**
 * Dummy notebook factory
 *
 * It returns the provided notebook model.
 */
class DummyModelFactory extends NotebookModelFactory {
  constructor(protected model: NotebookModel) {
    super();
  }

  /*
   * The context of a notebook component holds a model that already exists —
   * see `createNew` — and its path is most often the fallback session path,
   * not a document of the server. Declaring the factory collaborative would
   * make the `Context` constructor ask the drive for a shared model on that
   * path: on a server with `jupyter-collaboration`, the drive answers with a
   * fresh YNotebook CONNECTED to the room of the fallback path — an orphan
   * connection `createNew` then discards, but which keeps merging into, and
   * saving, the one room every editor of this kind shares.
   */
  get collaborative(): boolean {
    return false;
  }

  createNew(options?: DocumentRegistry.IModelOptions): NotebookModel {
    return this.model;
  }
}

function initializeContext(
  context: Context,
  id: string,
  path?: string,
  onSessionConnection?: OnSessionConnection,
  serverLess: boolean = false
) {
  const shuntContentManager = path ? false : true;

  // TODO we should implement our own thing rather this Javascript patch.
  // These are fixes on the Context and the SessionContext to have more control on the kernel launch.
  (context.sessionContext as any)._initialize = async (): Promise<boolean> => {
    const manager = context.sessionContext.sessionManager as SessionManager;
    await manager.ready;
    await manager.refreshRunning();
    const model = find(manager.running(), model => {
      return (
        model.kernel?.id === (context.sessionContext.kernelPreference.id ?? '')
      );
    });
    if (model) {
      try {
        const session = manager.connectTo({
          model: {
            ...model,
            path: path ?? model.path,
            name: path ?? model.name,
          },
          kernelConnectionOptions: {
            handleComms: true,
          },
        });
        (context!.sessionContext as any)._handleNewSession(session);
        // TODO Dispose the previous KernelConnection to avoid errors with Comms.
        // this._kernel?.connection?.dispose();
      } catch (err) {
        void (context!.sessionContext as any)._handleSessionError(err);
        return Promise.reject(err);
      }
    }
    return await (context!.sessionContext as any)._startIfNecessary();
  };

  // Custom dispose that does not dispose the model
  (context as any).dispose = (): void => {
    if (context.isDisposed) {
      return;
    }
    (context as any)._isDisposed = true;
    context.sessionContext.dispose();
    (context as any)._disposed.emit(void 0);
    Signal.clearData(context);
  };

  if (shuntContentManager) {
    // If nbformat is provided and we don't want to interact with the Content Manager.
    (context as any)._populate = async (): Promise<void> => {
      (context as any)._isPopulated = true;
      (context as any)._isReady = true;
      (context as any)._populatedPromise.resolve(void 0);
      // Add a checkpoint if none exists and the file is writable.
      // Force skip this step for nbformat notebooks.
      // await (context as any)._maybeCheckpoint(false);
      if (context.isDisposed) {
        return;
      }
      // Update the kernel preference.
      const name =
        (context as any)._model.defaultKernelName ||
        context.sessionContext.kernelPreference.name;
      (context as any).sessionContext.kernelPreference = {
        ...context.sessionContext.kernelPreference,
        name,
        language: (context as any)._model.defaultKernelLanguage,
      };

      if (!serverLess) {
        // Note: we don't wait on the session to initialize
        // so that the user can be shown the content before
        // any kernel has started.
        void context.sessionContext
          .initialize()
          .then((shouldSelect: boolean) => {
            if (shouldSelect) {
              void (context as any)._dialogs.selectKernel(
                (context!.sessionContext as any).sessionContext
              );
            }
          });
      }
    };
    (context as any).initialize = async (isNew: boolean): Promise<void> => {
      (context as Context<INotebookModel>).model.dirty = false;
      const now = new Date().toISOString();
      const model: Contents.IModel = {
        path: id,
        name: id,
        type: 'notebook',
        content: undefined,
        writable: true,
        created: now,
        last_modified: now,
        mimetype: 'application/x-ipynb+json',
        format: 'json',
      };
      (context as any)._updateContentsModel(model);
      await (context as any)._populate();
      (context as Context<INotebookModel>).model.sharedModel.clearUndoHistory();
    };
  }

  // Connect signals
  context.sessionContext.sessionChanged.connect(
    (
      _,
      args: IChangedArgs<
        Session.ISessionConnection | null,
        Session.ISessionConnection | null,
        'session'
      >
    ) => {
      const session = args.newValue;
      onSessionConnection?.(session ?? undefined);
    }
  );
  context.sessionContext.kernelChanged.connect(
    (
      _,
      args: IChangedArgs<
        JupyterKernel.IKernelConnection | null,
        JupyterKernel.IKernelConnection | null,
        'kernel'
      >
    ) => {
      const kernelConnection = args.newValue;
      if (kernelConnection && !kernelConnection.handleComms) {
        (kernelConnection as any).handleComms = true;
      }
    }
  );
  context.sessionContext.ready.then(() => {
    onSessionConnection?.(context?.sessionContext.session ?? undefined);
  });

  // Initialize the context
  context.initialize(path ? false : true);
}

/**
 * Service manager facade for missing manager.
 */
class NoServiceManager {
  private readonly _additionalDrives = new Set<string>();

  readonly contents = Object.freeze({
    fileChanged: { connect: () => {} },
    getSharedModelFactory(path: string): null {
      return null;
    },
    localPath: (path: string): string => {
      const parts = path.split('/');
      const firstParts = parts[0].split(':');
      if (
        firstParts.length === 1 ||
        !this._additionalDrives.has(firstParts[0])
      ) {
        return PathExt.removeSlash(path);
      }
      return PathExt.join(firstParts.slice(1).join(':'), ...parts.slice(1));
    },
    normalize(path: string): string {
      const parts = path.split(':');
      if (parts.length === 1) {
        return PathExt.normalize(path);
      }
      return `${parts[0]}:${PathExt.normalize(parts.slice(1).join(':'))}`;
    },
  });

  readonly kernelspecs = Object.freeze({
    // Ever hanging promise.
    ready: new Promise(() => {}),
  });

  readonly sessions = Object.freeze({
    // Ever hanging promise.
    ready: new Promise(() => {}),
  });

  // Always ready otherwise the spinner in the MainAreaWidget won't be discarded.
  readonly ready = Promise.resolve();
}

/**
 * Returns the nonce used in the page, if any.
 *
 * Based on https://github.com/cssinjs/jss/blob/master/packages/jss/src/DomRenderer.js
 */
function getNonce() {
  const node = document.querySelector('meta[property="csp-nonce"]');
  if (node) {
    return node.getAttribute('content');
  } else {
    return null;
  }
}
