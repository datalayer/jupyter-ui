/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the embeds start from when a host gives them nothing: a small
 * notebook and a cell, in plain Python, so they run in the browser kernel
 * (Pyodide) with nothing to install.
 *
 * @module components/embed/starters
 */

import type { INotebookContent } from '@jupyterlab/nbformat';

/** The source of the starter cell: a computation and its printed result. */
export const STARTER_CELL_SOURCE = `import sys

squares = [n * n for n in range(1, 11)]
print("Squares:", squares)
print("Their sum:", sum(squares))
print(f"Python {sys.version.split()[0]}, running in your browser")`;

const markdownCell = (source: string) => ({
  cell_type: 'markdown',
  metadata: {},
  source,
});

const codeCell = (source: string) => ({
  cell_type: 'code',
  execution_count: null,
  metadata: {},
  outputs: [],
  source,
});

/** The starter notebook: a markdown cell, then two code cells. */
export const starterNotebook = (
  title = 'A live notebook'
): INotebookContent => ({
  cells: [
    markdownCell(
      `# ${title}\n\nPython running in your browser. Run a cell with **Shift+Enter**, or every cell with **Run all**.`
    ),
    codeCell(`# Compound growth: 1,000 at 5% a year for ten years.
balance = 1000.0
rate = 0.05
years = list(range(0, 11))
balances = [round(balance * (1 + rate) ** year, 2) for year in years]
balances[-1]`),
    codeCell(`# The same numbers as a table.
print(f"{'Year':>4} | {'Balance':>10}")
print("-" * 17)
for year, amount in zip(years, balances):
    print(f"{year:>4} | {amount:>10,.2f}")`),
  ] as INotebookContent['cells'],
  metadata: {
    kernelspec: {
      display_name: 'Python 3 (ipykernel)',
      language: 'python',
      name: 'python3',
    },
    language_info: { name: 'python' },
  },
  nbformat: 4,
  nbformat_minor: 5,
});
