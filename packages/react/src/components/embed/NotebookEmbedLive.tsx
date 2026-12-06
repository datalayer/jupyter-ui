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
import { useJupyter } from '../../jupyter/JupyterUse';
import { JupyterReactTheme } from '../../theme/JupyterReactTheme';
import { Notebook } from '../notebook/Notebook';
import { useNotebookStore } from '../notebook/NotebookState';
import { EmbedLoading } from './EmbedLoading';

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
  const { serviceManager, defaultKernel } = useJupyter({
    lite: true,
    startDefaultKernel: true,
  });
  const notebookStore = useNotebookStore();
  if (!serviceManager || !defaultKernel) {
    return <EmbedLoading height={height} label="Starting Python" />;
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
        kernel={defaultKernel}
        serviceManager={serviceManager}
        nbformat={nbformat}
        height={height}
      />
    </JupyterReactTheme>
  );
};

export default NotebookEmbedLive;
