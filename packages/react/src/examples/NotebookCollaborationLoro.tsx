/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { createRoot } from 'react-dom/client';
import { NotebookCollaborationExample } from './NotebookCollaborationExample';

/**
 * Collaboration on a Loro room, the default: two people in one notebook of
 * a Jupyter server running `jupyter-server-nbmodel`.
 */
const NotebookCollaborationLoro = () => (
  <NotebookCollaborationExample
    backend="loro"
    title="Notebook Collaboration — Loro"
    requirement="Needs a Jupyter server with jupyter-server-nbmodel (its default collaboration backend is Loro)."
    path="notebook-collaboration-loro.ipynb"
  />
);

const div = document.createElement('div');
document.body.appendChild(div);
const root = createRoot(div);

root.render(<NotebookCollaborationLoro />);
