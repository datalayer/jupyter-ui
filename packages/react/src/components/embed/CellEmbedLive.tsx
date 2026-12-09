/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The heavy half of `CellEmbed`, loaded on first use: the cell itself, on a
 * kernel started in the browser.
 *
 * @module components/embed/CellEmbedLive
 */

import type { JSX } from 'react';
import { Box } from '@datalayer/primer-addons';
import { JupyterReactTheme } from '../../theme/JupyterReactTheme';
import { Cell } from '../cell/Cell';
import { EmbedLoading } from './EmbedLoading';
import { useBrowserKernel } from './useBrowserKernel';

export type CellEmbedLiveProps = {
  id: string;
  source: string;
  height: string;
  autoStart: boolean;
};

export const CellEmbedLive = ({
  id,
  source,
  height,
  autoStart,
}: CellEmbedLiveProps): JSX.Element => {
  // A kernel in the browser, of this cell's own: never the host's server.
  const { kernel, error } = useBrowserKernel();
  if (!kernel) {
    return (
      <EmbedLoading
        height={height}
        label={
          error
            ? `Python could not start in this browser: ${error}`
            : 'Starting Python'
        }
      />
    );
  }
  return (
    <JupyterReactTheme useBaseStyles={false}>
      <Box sx={{ minHeight: height }}>
        <Cell id={id} source={source} kernel={kernel} autoStart={autoStart} />
      </Box>
    </JupyterReactTheme>
  );
};

export default CellEmbedLive;
