/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A cell embedded in another page: the package's `Cell` in a framed card,
 * started from a source (the starter, a short computation, when none is
 * given), run by a kernel in the browser (Pyodide). Nothing is saved: a
 * reader may edit and run it, and the page keeps the source it was given.
 *
 * The cell is loaded on first use, so a host importing the embed does not
 * pull the Jupyter stack until it shows one.
 *
 * @module components/embed/CellEmbed
 */

import type { JSX } from 'react';
import { Suspense, lazy, useId } from 'react';
import { Card } from '@datalayer/primer-addons';
import { EmbedLoading } from './EmbedLoading';
import { STARTER_CELL_SOURCE } from './starters';

const CellEmbedLive = lazy(() => import('./CellEmbedLive'));

export type CellEmbedProps = {
  /** The cell's code; the starter cell when absent. */
  source?: string;
  /** The least height of the cell and its outputs, in CSS. */
  height?: string;
  /** Run the cell as soon as its kernel is ready. */
  autoStart?: boolean;
};

export const CellEmbed = ({
  source = STARTER_CELL_SOURCE,
  height = '200px',
  autoStart = false,
}: CellEmbedProps): JSX.Element => {
  const id = `cell-embed-${useId().replace(/:/g, '')}`;
  return (
    <Card
      border
      shadow="none"
      variant="default"
      sx={{ p: 0, overflow: 'hidden' }}
    >
      <Suspense
        fallback={<EmbedLoading height={height} label="Loading the cell" />}
      >
        <CellEmbedLive
          id={id}
          source={source}
          height={height}
          autoStart={autoStart}
        />
      </Suspense>
    </Card>
  );
};

export default CellEmbed;
