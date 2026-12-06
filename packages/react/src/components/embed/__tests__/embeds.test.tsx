/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The embeds: a framed card, a placeholder of their height while the Jupyter
 * stack loads, then the live part given the starter notebook or cell.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { describe, expect, it, jest, afterEach } from '@jest/globals';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react') as typeof import('react');
  const plain =
    (marker: string) =>
    ({
      sx: _sx,
      border: _b,
      shadow: _s,
      variant: _v,
      children,
      ...rest
    }: any) =>
      react.createElement('div', { [marker]: '', ...rest }, children);
  return { Box: plain('data-box'), Card: plain('data-card') };
});

const live: Record<string, any> = {};
jest.mock('../NotebookEmbedLive', () => ({
  __esModule: true,
  default: (props: any) => {
    live.notebook = props;
    return null;
  },
}));
jest.mock('../CellEmbedLive', () => ({
  __esModule: true,
  default: (props: any) => {
    live.cell = props;
    return null;
  },
}));

import { NotebookEmbed } from '../NotebookEmbed';
import { CellEmbed } from '../CellEmbed';
import { STARTER_CELL_SOURCE, starterNotebook } from '../starters';

let host: HTMLDivElement | undefined;
let root: Root | undefined;

const mount = async (element: ReactElement) => {
  const element_ = document.createElement('div');
  document.body.appendChild(element_);
  host = element_;
  const created = createRoot(element_);
  root = created;
  await act(async () => {
    created.render(element);
  });
  return element_;
};

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
  }
  host?.remove();
  root = undefined;
  host = undefined;
  delete live.notebook;
  delete live.cell;
});

describe('the starters', () => {
  it('is a notebook of a markdown cell and two code cells, titled by its heading', () => {
    const notebook = starterNotebook('Try it');
    expect(notebook.cells.map(cell => cell.cell_type)).toEqual([
      'markdown',
      'code',
      'code',
    ]);
    expect(String(notebook.cells[0].source)).toMatch(/^# Try it\n/);
    expect(notebook.nbformat).toBe(4);
    expect(STARTER_CELL_SOURCE).toContain('print(');
  });
});

describe('NotebookEmbed', () => {
  it('frames the starter notebook in a card and hands it to the live notebook', async () => {
    const shown = await mount(
      <NotebookEmbed title="A live notebook" height="300px" />
    );
    expect(shown.querySelector('[data-card]')).not.toBeNull();
    expect(live.notebook.height).toBe('300px');
    expect(live.notebook.id).toMatch(/^notebook-embed-/);
    expect(live.notebook.nbformat.cells).toHaveLength(3);
  });
});

describe('CellEmbed', () => {
  it('frames the starter cell in a card, not run until asked', async () => {
    const shown = await mount(<CellEmbed />);
    expect(shown.querySelector('[data-card]')).not.toBeNull();
    expect(live.cell.source).toBe(STARTER_CELL_SOURCE);
    expect(live.cell.autoStart).toBe(false);
    expect(live.cell.id).toMatch(/^cell-embed-/);
  });
});
