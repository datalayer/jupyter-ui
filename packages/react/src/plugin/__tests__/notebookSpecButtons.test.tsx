/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Export and Import beside Save: Export's main part downloads the notebook's
 * YAML, its menu the active cell's; Import's main part replaces the notebook
 * with a file, its menu adds the file's cells or its one cell, and a file that
 * does not fit is refused with why. On an example Import is off, Export on.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { parse } from 'yaml';

/** The split button as its props: a main part, and one button per menu entry. */
jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react') as typeof import('react');
  return {
    Box: ({ sx: _sx, children, ...rest }: any) =>
      react.createElement('div', rest, children),
    SplitButton: (props: any) =>
      react.createElement(
        'div',
        { role: 'group', 'aria-label': props['aria-label'] },
        react.createElement(
          'button',
          {
            'data-part': 'main',
            disabled: props.disabled,
            onClick: () => props.onRun(props.value),
          },
          props.children
        ),
        ...props.options.map((option: any) =>
          react.createElement(
            'button',
            {
              key: option.value,
              'data-option': option.value,
              disabled: props.disabled || option.disabled,
              onClick: () =>
                option.action
                  ? props.onSelect(option.value)
                  : props.onRun(option.value),
            },
            option.label
          )
        )
      ),
  };
});

const NOTEBOOK = {
  cells: [
    { cell_type: 'markdown', metadata: {}, source: '# Sales' },
    {
      cell_type: 'code',
      metadata: {},
      source: 'a = 1',
      outputs: [],
      execution_count: null,
    },
  ],
  metadata: {},
  nbformat: 4,
  nbformat_minor: 5,
};

const applied: unknown[] = [];

jest.mock('../store', () => ({
  openNotebookContent: () => NOTEBOOK,
  openActiveCell: () => ({ cell: NOTEBOOK.cells[1], index: 1 }),
  applyImportToOpenNotebook: (plan: unknown) => applied.push(plan),
}));

import { NotebookSpecButtons, type SpecMessage } from '../NotebookSpecButtons';

let host: HTMLDivElement;
let root: Root;
let messages: Array<SpecMessage | undefined>;
let downloads: Array<{ name: string; blob: Blob }>;

const render = (readOnly: boolean) =>
  act(() => {
    root.render(
      <NotebookSpecButtons
        name="analysis/sales.ipynb"
        readOnly={readOnly}
        onMessage={message => messages.push(message)}
      />
    );
  });

const group = (name: string) =>
  host.querySelector(`[role="group"][aria-label="${name}"]`)!;
const press = (element: Element) =>
  act(() => {
    (element as HTMLButtonElement).click();
  });

/** A file picked in the import's input, once a way to import was pressed. */
const pick = async (name: string, text: string) => {
  const input = host.querySelector(
    '[data-testid="notebook-import-file"]'
  ) as HTMLInputElement;
  const file = new File([text], name);
  Object.defineProperty(file, 'text', { value: async () => text });
  Object.defineProperty(input, 'files', {
    value: [file],
    configurable: true,
  });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
};

const blobText = (blob: Blob): Promise<string> =>
  new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  messages = [];
  downloads = [];
  applied.length = 0;
  let last: Blob | undefined;
  URL.createObjectURL = jest.fn((blob: Blob) => {
    last = blob;
    return 'blob:spec';
  }) as never;
  URL.revokeObjectURL = jest.fn() as never;
  jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    downloads.push({ name: this.download, blob: last! });
  });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.restoreAllMocks();
});

describe('Export', () => {
  it('downloads the whole notebook as YAML by its main part', async () => {
    render(false);
    press(group('Export').querySelector('[data-part="main"]')!);
    expect(downloads.map(each => each.name)).toEqual(['sales.notebook.yaml']);
    expect(parse(await blobText(downloads[0].blob))).toEqual(NOTEBOOK);
    expect(messages).toEqual([undefined]);
  });

  it('downloads the active cell alone from its menu', async () => {
    render(false);
    press(group('Export').querySelector('[data-option="cell"]')!);
    expect(downloads.map(each => each.name)).toEqual([
      'sales-cell-2.cell.yaml',
    ]);
    expect(parse(await blobText(downloads[0].blob))).toEqual(NOTEBOOK.cells[1]);
  });

  it('works on an example, where Import is off', () => {
    render(true);
    const exporting = group('Export').querySelectorAll('button');
    const importing = group('Import').querySelectorAll('button');
    expect(Array.from(exporting).every(button => !button.disabled)).toBe(true);
    expect(Array.from(importing).every(button => button.disabled)).toBe(true);
    press(group('Export').querySelector('[data-part="main"]')!);
    expect(downloads).toHaveLength(1);
  });
});

describe('Import', () => {
  it('replaces the notebook by its main part', async () => {
    render(false);
    press(group('Import').querySelector('[data-part="main"]')!);
    await pick('other.ipynb', JSON.stringify(NOTEBOOK));
    expect(applied).toEqual([{ mode: 'replace', notebook: NOTEBOOK }]);
    expect(messages.at(-1)).toEqual({
      variant: 'success',
      text: 'other.ipynb now is the notebook: Save keeps it.',
    });
  });

  it('adds the cells of a notebook file from its menu', async () => {
    render(false);
    press(group('Import').querySelector('[data-option="append-cells"]')!);
    await pick(
      'other.notebook.yaml',
      'nbformat: 4\ncells:\n  - cell_type: markdown\n    source: Hi\n'
    );
    expect(applied).toEqual([
      {
        mode: 'append-cells',
        cells: [{ cell_type: 'markdown', source: 'Hi', metadata: {} }],
      },
    ]);
  });

  it('adds one cell from its menu, and refuses a notebook there', async () => {
    render(false);
    press(group('Import').querySelector('[data-option="append-cell"]')!);
    await pick('other.ipynb', JSON.stringify(NOTEBOOK));
    expect(applied).toEqual([]);
    expect(messages.at(-1)).toEqual({
      variant: 'danger',
      text: 'other.ipynb is a whole notebook, not one cell: import it, or add its cells.',
    });
    press(group('Import').querySelector('[data-option="append-cell"]')!);
    await pick('x-cell-1.cell.yaml', 'cell_type: code\nsource: b = 2\n');
    expect(applied).toEqual([
      {
        mode: 'append-cell',
        cells: [
          {
            cell_type: 'code',
            source: 'b = 2',
            metadata: {},
            outputs: [],
            execution_count: null,
          },
        ],
      },
    ]);
  });

  it('refuses a file of another kind, changing nothing', async () => {
    render(false);
    press(group('Import').querySelector('[data-part="main"]')!);
    await pick('notes.txt', 'hello');
    expect(applied).toEqual([]);
    expect(messages.at(-1)).toEqual({
      variant: 'danger',
      text: 'notes.txt is not a notebook file: import a .yaml, .yml, .json or .ipynb file.',
    });
  });
});
