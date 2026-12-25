/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { INotebookContent } from '@jupyterlab/nbformat';
import {
  JupyterReactTheme,
  Notebook,
  useJupyter,
  CellSidebarExtension,
  CellSidebarButton,
  KernelIndicator,
} from '@datalayer/jupyter-react';
import { Box } from '@primer/react';

import nbformat1 from './examples/NotebookExample1.ipynb.json';

const meta: Meta<typeof Notebook> = {
  title: 'Components/Notebook',
  component: Notebook,
  argTypes: {
    initCode: {
      control: 'text',
    },
  },
} as Meta<typeof Notebook>;

export default meta;

type Story = StoryObj<typeof Notebook | { initCode?: string }>;

const NotebookWithKernel = (props: {
  nbformat: INotebookContent;
  id: string;
  height?: string;
  maxHeight?: string;
  cellSidebarMargin?: number;
  readonly?: boolean;
}) => {
  const { serviceManager, defaultKernel } = useJupyter({
    startDefaultKernel: true,
    lite: true,
  });
  const extensions = useMemo(
    () => [new CellSidebarExtension({ factory: CellSidebarButton })],
    [],
  );
  return (
    <>
      {serviceManager && defaultKernel ? (
        <>
          <Box>
            <KernelIndicator
              kernel={defaultKernel?.connection}
              label="Kernel Indicator"
            />
          </Box>
          <Notebook
            nbformat={props.nbformat}
            id={props.id}
            kernel={defaultKernel}
            serviceManager={serviceManager}
            height={props.height || 'calc(100vh - 2.6rem)'}
            maxHeight={props.maxHeight}
            cellSidebarMargin={props.cellSidebarMargin}
            readonly={props.readonly}
            extensions={extensions}
          />
        </>
      ) : (
        <Box>Loading Jupyter...</Box>
      )}
    </>
  );
};

const Template = (
  args,
  { globals: { labComparison: _labComparison = true }, ..._rest },
) => {
  const { browser: _browser, initCode: _initCode, ...others } = args;

  return (
    <JupyterReactTheme>
      <NotebookWithKernel {...others} />
    </JupyterReactTheme>
  );
};

export const Default: Story = {
  render: (args, _options) =>
    Template.bind({})(args, { globals: { labComparison: true } }),
};
Default.args = {
  //  lite: false,
  initCode: '',
  path: undefined,
  id: 'notebook-default-id',
  nbformat: nbformat1 as INotebookContent,
  //  cellMetadataPanel: false,
  cellSidebarMargin: 120,
  height: '100vh',
  maxHeight: '100vh',
  readonly: false,
  renderers: [],
};

export const Playground: Story = {
  render: (args, _options) =>
    Template.bind({})(args, { globals: { labComparison: true } }),
};
Playground.args = {
  ...Default.args,
  path: 'ipywidgets.ipynb',
  id: 'playground-id',
};

const WIDGETS_EXAMPLE = {
  cells: [
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `import ipywidgets as widgets
w = widgets.IntSlider()
w`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `from IPython.display import display
display(w)`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `a = widgets.FloatText()
b = widgets.FloatSlider()
display(a,b)
link = widgets.jslink((a, 'value'), (b, 'value'))`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `import numpy as np
import bqplot.pyplot as plt
size = 100
scale = 100.0
np.random.seed(0)
x_data = np.arange(size)
y_data = np.cumsum(np.random.randn(size) * scale)
fig = plt.figure(title="First Example")
plt.plot(y_data)
fig`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `from ipyleaflet import Map, Marker
center = (52.204793, 360.121558)
m = Map(center=center, zoom=15)
marker = Marker(location=center, draggable=True)
m.add(marker)
marker.location = (50, 356)
m`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `import ipyreact
class ConfettiWidget(ipyreact.ReactWidget):
    _esm = """
    import confetti from "canvas-confetti";
    import * as React from "react";

    export default function({value, set_value, debug}) {
        return <button onClick={() => confetti() && set_value(value + 1)}>
            {value || 0} times confetti
        </button>
    };"""
ConfettiWidget()`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `import plotly.express as px
df = px.data.stocks()
fig = px.line(df, x="date", y=df.columns,
              hover_data={"date": "|%B %d, %Y"},
              title='custom tick labels')
fig.update_xaxes(
    dtick="M1",
    tickformat="%b %Y",
    range=["2018-01-01", "2018-12-31"])
fig.show()`,
    },
    {
      metadata: {},
      cell_type: 'code',
      outputs: [],
      source: `from matplotlib import pyplot as plt
import numpy as np
%matplotlib widget
x = np.linspace(0, 1, 100)
y = 0.2+0.4*x**2+0.3*x*np.sin(15*x)+0.05*np.cos(50*x)
plt.figure(figsize=(6, 6))
plt.plot(x, y)`,
    },
  ],
  metadata: {
    kernelspec: {
      display_name: 'Python 3 (ipykernel)',
      language: 'python',
      name: 'python3',
    },
    language_info: {
      codemirror_mode: {
        name: 'ipython',
        version: 3,
      },
      file_extension: '.py',
      mimetype: 'text/x-python',
      name: 'python',
      nbconvert_exporter: 'python',
      pygments_lexer: 'ipython3',
      version: '3.11.4',
    },
  },
  nbformat: 4,
  nbformat_minor: 5,
};

const INIT_EXAMPLE = {
  ...WIDGETS_EXAMPLE,
  cells: [
    {
      cell_type: 'code',
      metadata: {
        trusted: false,
      },
      outputs: [],
      source: `import micropip
await micropip.install('ipywidgets')
await micropip.install('bqplot')
await micropip.install('ipyleaflet')
await micropip.install('ipyreact')
await micropip.install('plotly')
await micropip.install('nbformat')
await micropip.install('ipympl')`,
    },
    ...WIDGETS_EXAMPLE.cells,
  ],
};

export const IpywidgetsState: Story = {
  render: (args, _options) =>
    Template.bind({})(args, { globals: { labComparison: true } }),
};
IpywidgetsState.args = {
  ...Default.args,
  height: '200px',
  maxHeight: '200px',
  url: 'https://raw.githubusercontent.com/datalayer/jupyter-ui/main/packages/react/src/examples/notebooks/IPyWidgetsExampleWithState.ipynb.json',
};

export const Matplotlib: Story = {
  render: (args, _options) =>
    Template.bind({})(args, { globals: { labComparison: true } }),
};
Matplotlib.args = {
  ...Default.args,
  url: 'https://raw.githubusercontent.com/datalayer/jupyter-ui/main/packages/react/src/examples/notebooks/Matplotlib.ipynb.json',
};

export const LitePython: Story = {
  render: (args, _options) =>
    Template.bind({})(args, { globals: { labComparison: true } }),
};
LitePython.args = {
  ...Default.args,
  //  lite: true,
  nbformat: INIT_EXAMPLE,
};

export const LitePythonInit: Story = {
  render: (args, _options) =>
    Template.bind({})(args, { globals: { labComparison: true } }),
};
LitePythonInit.args = {
  ...Default.args,
  //  lite: true,
  initCode: `import micropip
await micropip.install('ipywidgets')
await micropip.install('bqplot')
await micropip.install('ipyleaflet')
await micropip.install('ipyreact')
await micropip.install('plotly')
await micropip.install('nbformat')
await micropip.install('ipympl')`,
  nbformat: WIDGETS_EXAMPLE,
};
