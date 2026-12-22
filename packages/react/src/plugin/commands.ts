/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The notebooks plugin's commands: find, open, create, save, close, and the
 * notebook tools of `@datalayer/jupyter-react/tools`, each the command of its
 * operation, run on the open notebook through the notebook store. On an
 * example, which is read-only, only the tools that read run.
 *
 * Apart from the plugin so they can be registered, and tested, without a page.
 *
 * @module plugin/commands
 */

import type { ReactorCommand } from '@datalayer/reactor';
import { DefaultExecutor } from '@datalayer/reactor/tools';
import { notebookStore } from '../components/notebook/NotebookState';
import { notebookToolDefinitions, notebookToolOperations } from '../tools';
import { NOTEBOOKS_COMMANDS, notebookToolCommandOf } from './agentTools';
import {
  closeNotebook,
  createNotebook,
  getNotebooksState,
  loadNotebooks,
  notebookIdOf,
  openAdapter,
  openExample,
  openNotebook,
  readOnlyReason,
  saveOpenNotebook,
  whenOpenNotebookReady,
} from './store';

type Dispose = () => void;
type RegisterCommand = <A, R = void>(command: ReactorCommand<A, R>) => Dispose;

const pathOf = (argument: { path?: unknown } | undefined): string => {
  const path = typeof argument?.path === 'string' ? argument.path.trim() : '';
  if (!path) {
    throw new Error(
      'Which notebook? Pass its `path`, as notebooks_list_notebooks lists it.'
    );
  }
  return path;
};

const exampleOf = (argument: { name?: unknown } | undefined): string => {
  const name = typeof argument?.name === 'string' ? argument.name.trim() : '';
  if (!name) {
    throw new Error(
      'Which example? Pass its `name`, as notebooks_list_examples lists it.'
    );
  }
  return name;
};

/** The open notebook's id, once its editor is ready; a sentence when none is open. */
const openNotebookId = async (): Promise<string> => {
  const { open } = getNotebooksState();
  if (!open) {
    throw new Error(
      'No notebook is open. Open one with notebooks_open_notebook, or create one with notebooks_create_notebook.'
    );
  }
  await whenOpenNotebookReady();
  return notebookIdOf(open);
};

/** Register every command of the plugin; the disposer unregisters them. */
export function registerNotebookCommands(
  registerCommand: RegisterCommand
): Dispose {
  const undo = [
    registerCommand<void, unknown>({
      id: NOTEBOOKS_COMMANDS.list,
      name: 'List the notebooks',
      description: 'The notebooks of the served directory',
      category: 'Notebooks',
      execute: async () => {
        const notebooks = await loadNotebooks();
        return { open: getNotebooksState().open ?? null, notebooks };
      },
    }),
    registerCommand<{ path?: string } | undefined, unknown>({
      id: NOTEBOOKS_COMMANDS.open,
      name: 'Open a notebook',
      description: 'Open a notebook by its path',
      category: 'Notebooks',
      execute: async argument => {
        const path = pathOf(argument);
        await openNotebook(path);
        await whenOpenNotebookReady();
        return {
          ok: true,
          path,
          cells: openAdapter()?.model?.cells.length ?? 0,
        };
      },
    }),
    registerCommand<{ path?: string; example?: string } | undefined, unknown>({
      id: NOTEBOOKS_COMMANDS.create,
      name: 'New notebook',
      description:
        'Create a notebook at a path, empty or starting as a copy of an example, and open it',
      category: 'Notebooks',
      execute: async argument => {
        const example = argument?.example;
        if (
          example !== undefined &&
          (typeof example !== 'string' || !example)
        ) {
          throw new Error(
            'example is the file name of an example, as notebooks_list_examples gives it'
          );
        }
        const entry = await createNotebook(pathOf(argument), example);
        await whenOpenNotebookReady();
        return { ok: true, path: entry.path };
      },
    }),
    registerCommand<void, unknown>({
      id: NOTEBOOKS_COMMANDS.listExamples,
      name: 'List the examples',
      description:
        'The example notebooks; one opens as a copy in the directory',
      category: 'Notebooks',
      execute: async () => {
        await loadNotebooks();
        return {
          examples: getNotebooksState().examples.map(example => ({
            name: example.path,
            title: example.title,
            cells: example.cells,
          })),
        };
      },
    }),
    registerCommand<{ name?: string } | undefined, unknown>({
      id: NOTEBOOKS_COMMANDS.openExample,
      name: 'Open an example',
      description: 'Create a copy of an example in the directory, and open it',
      category: 'Notebooks',
      execute: async argument => {
        const entry = await openExample(exampleOf(argument));
        await whenOpenNotebookReady();
        return { ok: true, path: entry.path };
      },
    }),
    registerCommand<void, unknown>({
      id: NOTEBOOKS_COMMANDS.save,
      name: 'Save the notebook',
      description: 'Write the open notebook to its file',
      category: 'Notebooks',
      execute: async () => {
        const entry = await saveOpenNotebook();
        return { ok: true, path: entry.path, cells: entry.cells };
      },
    }),
    registerCommand<void, unknown>({
      id: NOTEBOOKS_COMMANDS.close,
      name: 'Show the notebooks',
      description: 'Close the open notebook and show the list',
      category: 'Notebooks',
      execute: async () => {
        await closeNotebook();
        return { ok: true };
      },
    }),
    // The notebook tools, each the command of its operation, on the open notebook.
    ...notebookToolDefinitions.map(definition =>
      registerCommand<Record<string, unknown> | undefined, unknown>({
        id: notebookToolCommandOf(definition.operation),
        name: definition.displayName,
        description: definition.description,
        category: 'Notebooks',
        execute: async argument => {
          const operation = notebookToolOperations[definition.operation];
          if (!operation) {
            throw new Error(`No notebook operation '${definition.operation}'.`);
          }
          const id = await openNotebookId();
          // An example is read-only: its cells are read, never written or run.
          const readOnly = readOnlyReason();
          if (readOnly && !definition.tags?.includes('read')) {
            throw new Error(
              `${readOnly} Make one with notebooks_open_example, then work on the copy.`
            );
          }
          return operation.execute(argument ?? {}, {
            executor: new DefaultExecutor(
              id,
              notebookStore.getState() as unknown as Record<string, unknown>
            ),
            documentId: id,
            format: 'json',
          });
        },
      })
    ),
  ];
  return () => undo.forEach(dispose => dispose());
}
