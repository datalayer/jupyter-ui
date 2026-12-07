/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { Meta, StoryObj } from '@storybook/react';
import { CellEmbed, NotebookEmbed } from '@datalayer/jupyter-react';

const meta: Meta<typeof NotebookEmbed> = {
  title: 'Components/Embed',
  component: NotebookEmbed,
  argTypes: {
    title: {
      control: 'text',
    },
    height: {
      control: 'text',
    },
  },
} as Meta<typeof NotebookEmbed>;

export default meta;

type Story = StoryObj<typeof NotebookEmbed>;

export const Default: Story = {
  render: args => <NotebookEmbed {...args} />,
  args: {
    title: 'A live notebook',
    height: '520px',
  },
};

export const Cell: StoryObj<typeof CellEmbed> = {
  render: args => <CellEmbed {...args} />,
  args: {
    source: `print("Hello from a cell running in your browser")`,
    height: '200px',
    autoStart: false,
  },
};
