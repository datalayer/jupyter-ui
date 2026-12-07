/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { Meta, StoryObj } from '@storybook/react';
import type { IOutput } from '@jupyterlab/nbformat';
import { JupyterReactTheme, Output } from '@datalayer/jupyter-react';

const meta: Meta<typeof Output> = {
  title: 'Components/Output',
  component: Output,
  argTypes: {
    showEditor: {
      control: 'boolean',
    },
    showControl: {
      control: 'boolean',
    },
  },
} as Meta<typeof Output>;

export default meta;

type Story = StoryObj<typeof Output>;

const OUTPUTS: IOutput[] = [
  {
    output_type: 'execute_result',
    data: {
      'text/html': [
        '<h3>Pre-computed result</h3><p>Rendered from outputs.</p>',
      ],
    },
    execution_count: 1,
    metadata: {},
  },
];

const Template = (args, { globals: { labComparison } }) => {
  return (
    <JupyterReactTheme>
      <Output {...args} />
    </JupyterReactTheme>
  );
};

export const Default: Story = Template.bind({}) as Story;
Default.args = {
  outputs: OUTPUTS,
  showEditor: false,
  showControl: false,
  showKernelProgressBar: false,
};

export const WithEditor: Story = Template.bind({}) as Story;
WithEditor.args = {
  code: `print("Hello from an Output")`,
  showEditor: true,
  showControl: true,
  autoRun: false,
};
