/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What an AI agent may do with the notebooks plugin: its commands, as tools.
 *
 * Two kinds. The plugin's own commands find, open, create and save a
 * notebook. The notebook tools of `@datalayer/jupyter-react/tools` — read,
 * insert, update, delete and run cells, execute code — each become the
 * plugin's command `notebooks.<operation>`, run on the open notebook; their
 * names, descriptions and parameters are the tools' own, so the agent here
 * reads the same tools as every other host of them.
 *
 * @module plugin/agentTools
 */

import { defineAgentTools } from '@datalayer/reactor';
import { notebookToolDefinitions } from '../tools';

/** The plugin's short name: the bundle's id and the commands' namespace. */
export const NOTEBOOKS_TOOLS_NAME = 'notebooks';

export const NOTEBOOKS_COMMANDS = {
  list: 'notebooks.list',
  open: 'notebooks.open',
  create: 'notebooks.create',
  save: 'notebooks.save',
  close: 'notebooks.close',
  listExamples: 'notebooks.listExamples',
  openExample: 'notebooks.openExample',
} as const;

/** The command a notebook tool's operation runs as: `notebooks.insertCell`. */
export const notebookToolCommandOf = (operation: string): string =>
  `${NOTEBOOKS_TOOLS_NAME}.${operation}`;

const PATH_PARAMETERS = {
  type: 'object',
  properties: {
    path: {
      type: 'string',
      description:
        "The notebook's path from the served directory, `/` between folders, ending in `.ipynb`, as notebooks_list_notebooks lists it.",
    },
  },
  required: ['path'],
};

const CREATE_PARAMETERS = {
  type: 'object',
  properties: {
    ...PATH_PARAMETERS.properties,
    example: {
      type: 'string',
      description:
        'Optional. The file name of the example the notebook starts as, as notebooks_list_examples lists it; an empty notebook when left out.',
    },
  },
  required: ['path'],
};

const EXAMPLE_PARAMETERS = {
  type: 'object',
  properties: {
    name: {
      type: 'string',
      description:
        "The example's file name, ending in `.ipynb`, as notebooks_list_examples lists it.",
    },
  },
  required: ['name'],
};

export const NOTEBOOKS_AGENT_TOOLS = defineAgentTools({
  id: NOTEBOOKS_TOOLS_NAME,
  version: '1.0.0',
  name: 'Notebooks',
  description:
    'Find, open, create and save the Jupyter notebooks of the served directory, start from an example, and read, write and run the cells of the open one.',
  plugin: '@datalayer/jupyter-react/plugin',
  commands: [
    {
      name: 'notebooks_list_notebooks',
      command: NOTEBOOKS_COMMANDS.list,
      description:
        'Every notebook of the served directory (path, title, cell count, last change) and which one is open.',
      annotations: { readOnlyHint: true },
    },
    {
      name: 'notebooks_open_notebook',
      command: NOTEBOOKS_COMMANDS.open,
      description:
        'Open a notebook beside the conversation. The cell tools act on the open notebook only.',
      parameters: PATH_PARAMETERS,
    },
    {
      name: 'notebooks_create_notebook',
      command: NOTEBOOKS_COMMANDS.create,
      description:
        'Create a notebook at a path that does not exist yet, and open it: empty, or starting as a copy of an example.',
      parameters: CREATE_PARAMETERS,
    },
    {
      name: 'notebooks_list_examples',
      command: NOTEBOOKS_COMMANDS.listExamples,
      description:
        'The example notebooks that come with the command (file name, title, cell count). Opening one writes a copy in the served directory.',
      annotations: { readOnlyHint: true },
    },
    {
      name: 'notebooks_open_example',
      command: NOTEBOOKS_COMMANDS.openExample,
      description:
        'Open an example: a copy of it is created in the served directory under a free name, and opened. Its path is returned.',
      parameters: EXAMPLE_PARAMETERS,
    },
    {
      name: 'notebooks_save_notebook',
      command: NOTEBOOKS_COMMANDS.save,
      description: 'Write the open notebook, as it now is, to its file.',
    },
    ...notebookToolDefinitions.map(definition => ({
      name: definition.name,
      command: notebookToolCommandOf(definition.operation),
      description: definition.description,
      parameters: definition.parameters as unknown as Record<string, unknown>,
    })),
  ],
});
