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
import { useJupyter } from '../../jupyter/JupyterUse';
import { JupyterReactTheme } from '../../theme/JupyterReactTheme';
import { Cell } from '../cell/Cell';
import { EmbedLoading } from './EmbedLoading';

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
  const { defaultKernel } = useJupyter({
    lite: true,
    startDefaultKernel: true,
  });
  if (!defaultKernel) {
    return <EmbedLoading height={height} label="Starting Python" />;
  }
  return (
    <JupyterReactTheme useBaseStyles={false}>
      <Box sx={{ minHeight: height }}>
        <Cell
          id={id}
          source={source}
          kernel={defaultKernel}
          autoStart={autoStart}
        />
      </Box>
    </JupyterReactTheme>
  );
};

export default CellEmbedLive;
