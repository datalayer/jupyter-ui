/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The heavy half of `NotebookEmbed`, loaded on first use: the notebook
 * itself, on a kernel started in the browser.
 *
 * @module components/embed/NotebookEmbedLive
 */

import type { JSX } from 'react';
import { Button } from '@primer/react';
import { PlayIcon } from '@primer/octicons-react';
import type { INotebookContent } from '@jupyterlab/nbformat';
import { Box } from '@datalayer/primer-addons';
import { JupyterReactTheme } from '../../theme/JupyterReactTheme';
import { Notebook } from '../notebook/Notebook';
import { useNotebookStore } from '../notebook/NotebookState';
import { EmbedLoading } from './EmbedLoading';
import { useBrowserKernel } from './useBrowserKernel';

export type NotebookEmbedLiveProps = {
  id: string;
  nbformat: INotebookContent;
  height: string;
};

export const NotebookEmbedLive = ({
  id,
  nbformat,
  height,
}: NotebookEmbedLiveProps): JSX.Element => {
  // A kernel in the browser, of this notebook's own: never the host's server.
  const { serviceManager, kernel, error } = useBrowserKernel();
  const notebookStore = useNotebookStore();
  if (!serviceManager || !kernel) {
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
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'flex-end',
          px: 2,
          py: 1,
          borderBottom: '1px solid',
          borderColor: 'border.default',
        }}
      >
        <Button
          size="small"
          leadingVisual={PlayIcon}
          onClick={() => notebookStore.runAll(id)}
        >
          Run all
        </Button>
      </Box>
      <Notebook
        id={id}
        kernel={kernel}
        serviceManager={serviceManager}
        nbformat={nbformat}
        height={height}
      />
    </JupyterReactTheme>
  );
};

export default NotebookEmbedLive;
