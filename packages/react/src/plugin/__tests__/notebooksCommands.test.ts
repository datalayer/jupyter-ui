/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The notebooks plugin's commands, as an agent reaches them: every tool of
 * the bundle names a command the plugin registers, and a notebook tool runs
 * on the open notebook through the notebook store, by the id the view gives
 * that notebook's editor.
 */

import { beforeEach, describe, expect, it } from '@jest/globals';

import { notebookStore } from '../../components/notebook/NotebookState';
import { NOTEBOOKS_AGENT_TOOLS } from '../agentTools';
import { registerNotebookCommands } from '../commands';
import { notebookIdOf, notebooksStore } from '../store';

type Registered = { id: string; execute: (argument?: unknown) => unknown };

const register = (): Map<string, Registered> => {
  const commands = new Map<string, Registered>();
  registerNotebookCommands(((command: Registered) => {
    commands.set(command.id, command);
    return () => commands.delete(command.id);
  }) as never);
  return commands;
};

let calls: Array<[string, unknown[]]> = [];

/** Just enough editor: a model, and the adapter methods the tools reach. */
const fakeAdapter = () => ({
  model: { cells: { length: 2 } },
  readAllCells: (...args: unknown[]) => {
    calls.push(['readAllCells', args]);
    return [
      { index: 0, type: 'code', source: 'a = 1' },
      { index: 1, type: 'markdown', source: '# Title' },
    ];
  },
  updateCell: (...args: unknown[]) => {
    calls.push(['updateCell', args]);
    return '- a = 1\n+ a = 2';
  },
  runCell: async (...args: unknown[]) => {
    calls.push(['runCell', args]);
    return { execution_count: 1, outputs: [] };
  },
});

const openWithEditor = (path: string) => {
  notebooksStore.setState({ open: path });
  const notebooks = new Map(notebookStore.getState().notebooks);
  notebooks.set(notebookIdOf(path), { adapter: fakeAdapter() } as never);
  notebookStore.getState().setNotebooks(notebooks);
};

beforeEach(() => {
  calls = [];
  notebookStore.getState().setNotebooks(new Map());
  notebooksStore.setState({ open: undefined });
});

describe('the notebooks agent tools', () => {
  it('name commands the plugin registers, and nothing else', () => {
    const commands = register();
    const named = NOTEBOOKS_AGENT_TOOLS.commands.map(tool => tool.command);
    expect(named.filter(id => !commands.has(id))).toEqual([]);
    expect(NOTEBOOKS_AGENT_TOOLS.toolset).toEqual(
      expect.arrayContaining([
        'notebooks_open_notebook',
        'datalayer_readAllCells',
        'datalayer_insertCell',
        'datalayer_executeCodeInNotebook',
      ])
    );
  });

  it('read the open notebook through the notebook store', async () => {
    openWithEditor('analysis/sales.ipynb');
    const commands = register();
    const result = (await commands
      .get('notebooks.readAllCells')!
      .execute({})) as {
      success?: boolean;
    };
    expect(calls.map(([name]) => name)).toEqual(['readAllCells']);
    expect(JSON.stringify(result)).toContain('a = 1');
  });

  it('change a cell of the open notebook and answer with the diff', async () => {
    openWithEditor('intro.ipynb');
    const commands = register();
    const result = await commands
      .get('notebooks.updateCell')!
      .execute({ index: 0, source: 'a = 2' });
    expect(calls.find(([name]) => name === 'updateCell')?.[1]).toEqual([
      0,
      'a = 2',
    ]);
    expect(JSON.stringify(result)).toContain('+ a = 2');
  });

  it('say which tool opens a notebook when none is open', async () => {
    const commands = register();
    await expect(
      commands.get('notebooks.readAllCells')!.execute({})
    ).rejects.toThrow(/notebooks_open_notebook/);
  });
});
