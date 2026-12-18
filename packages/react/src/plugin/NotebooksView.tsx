/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The main view of the notebooks plugin: the open notebook, or the list.
 *
 * @module plugin/NotebooksView
 */

import type { JSX } from 'react';
import { NotebooksList } from './NotebooksList';
import { NotebookWorkspace } from './NotebookWorkspace';
import { useNotebooksState } from './store';

export const NotebooksView = (): JSX.Element => {
  const { open } = useNotebooksState();
  return open ? <NotebookWorkspace path={open} /> : <NotebooksList />;
};
