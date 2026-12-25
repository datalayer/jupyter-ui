/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { Flash, Text } from '@primer/react';
import { useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { CellSidebarExtension } from '../components';
import { CellSidebarButton } from '../components/notebook/cell/sidebar/CellSidebarButton';
import { Notebook } from '../components/notebook/Notebook';
import { DISABLED_CORE1_JUPYTER_SERVER_URL, useJupyter } from '../jupyter';
import { DISABLED_LABEL, LOCAL_JUPYTER_SERVER_URL } from './executionTargets';
import { ExampleJupyterReactTheme } from './ExampleJupyterReactTheme';
import { NotebookToolbar } from './../components/notebook/toolbar/NotebookToolbar';

/*
 * The Jupyter server on core1 is disabled: the entry is shown, and nothing
 * connects to it.
 */
const Core1JupyterServerDisabled = () => (
  <Flash variant="warning" aria-disabled="true">
    {DISABLED_LABEL}: {DISABLED_CORE1_JUPYTER_SERVER_URL}
  </Flash>
);

const NotebookJupyterReactThemeExample = () => {
  const { serviceManager, defaultKernel } = useJupyter({
    startDefaultKernel: true,
    jupyterServerUrl: LOCAL_JUPYTER_SERVER_URL,
    jupyterServerToken:
      '60c1661cc408f978c309d04157af55c9588ff9557c9380e4fb50785750703da6',
  });
  const extensions = useMemo(
    () => [new CellSidebarExtension({ factory: CellSidebarButton })],
    []
  );
  return (
    <ExampleJupyterReactTheme>
      {serviceManager && defaultKernel && (
        <Notebook
          id="notebook-jupyter-react-theme-id"
          kernel={defaultKernel}
          serviceManager={serviceManager}
          path="ipywidgets.ipynb"
          height="calc(100vh - 250px)" // (Height - Toolbar Height).
          extensions={extensions}
          Toolbar={NotebookToolbar}
        />
      )}
    </ExampleJupyterReactTheme>
  );
};

const div = document.createElement('div');
document.body.appendChild(div);
const root = createRoot(div);

root.render(
  <>
    <Text as="h1">Jupyter Server on core1</Text>
    <Core1JupyterServerDisabled />
    <Text as="h1">Local Jupyter Server (with a Jupyter React Theme)</Text>
    <NotebookJupyterReactThemeExample />
  </>
);
