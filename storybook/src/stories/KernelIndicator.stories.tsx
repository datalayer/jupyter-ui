/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { Meta, StoryObj } from '@storybook/react';
import {
  JupyterReactTheme,
  KernelIndicator,
  useJupyter,
} from '@datalayer/jupyter-react';

const STATES = [
  'connecting',
  'connected-unknown',
  'connected-starting',
  'connected-idle',
  'connected-busy',
  'connected-terminating',
  'connected-restarting',
  'connected-autorestarting',
  'connected-dead',
  'disconnected',
  'disconnecting',
  'undefined',
];

const meta: Meta<typeof KernelIndicator> = {
  title: 'Components/KernelIndicator',
  component: KernelIndicator,
  argTypes: {
    state: {
      control: 'select',
      options: STATES,
    },
    variant: {
      control: 'radio',
      options: ['jupyter', 'marimo'],
    },
    bordered: {
      control: 'boolean',
    },
  },
} as Meta<typeof KernelIndicator>;

export default meta;

type Story = StoryObj<typeof KernelIndicator>;

/** Status only: the state is given, no kernel is connected. */
export const Default: Story = {
  render: args => (
    <JupyterReactTheme>
      <KernelIndicator {...args} />
    </JupyterReactTheme>
  ),
  args: {
    label: 'Python 3',
    state: 'connected-idle',
    kernelName: 'python3',
    bordered: true,
  },
};

const LiveIndicator = () => {
  const { defaultKernel } = useJupyter({
    startDefaultKernel: true,
    lite: true,
  });
  return (
    <KernelIndicator
      kernel={defaultKernel?.connection}
      label="Default kernel"
    />
  );
};

/** Follows the default kernel of the configured Jupyter server. */
export const WithKernel: Story = {
  render: () => (
    <JupyterReactTheme>
      <LiveIndicator />
    </JupyterReactTheme>
  ),
};
