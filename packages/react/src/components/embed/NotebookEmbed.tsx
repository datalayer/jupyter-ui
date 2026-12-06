/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A notebook embedded in another page: the package's `Notebook` in a framed
 * card, started from a notebook (the starter, a markdown cell and two code
 * cells, when none is given), its cells run by a kernel in the browser
 * (Pyodide). Nothing is saved: a reader may try it, and the page keeps the
 * notebook it was given.
 *
 * The notebook is loaded on first use, so a host importing the embed does
 * not pull the Jupyter stack until it shows one.
 *
 * @module components/embed/NotebookEmbed
 */

import type { JSX } from 'react';
import { Suspense, lazy, useId, useMemo } from 'react';
import type { INotebookContent } from '@jupyterlab/nbformat';
import { Card } from '@datalayer/primer-addons';
import { EmbedLoading } from './EmbedLoading';
import { starterNotebook } from './starters';

const NotebookEmbedLive = lazy(() => import('./NotebookEmbedLive'));

export type NotebookEmbedProps = {
  /** The notebook to show; the starter notebook when absent. */
  nbformat?: INotebookContent;
  /** The title the starter notebook is given (its first heading). */
  title?: string;
  /** How tall the notebook's scrolling area is, in CSS. */
  height?: string;
};

export const NotebookEmbed = ({
  nbformat,
  title = 'A live notebook',
  height = '520px',
}: NotebookEmbedProps): JSX.Element => {
  const id = `notebook-embed-${useId().replace(/:/g, '')}`;
  const content = useMemo(
    () => nbformat ?? starterNotebook(title),
    [nbformat, title]
  );
  return (
    <Card
      border
      shadow="none"
      variant="default"
      sx={{ p: 0, overflow: 'hidden' }}
    >
      <Suspense
        fallback={<EmbedLoading height={height} label="Loading the notebook" />}
      >
        <NotebookEmbedLive id={id} nbformat={content} height={height} />
      </Suspense>
    </Card>
  );
};

export default NotebookEmbed;
