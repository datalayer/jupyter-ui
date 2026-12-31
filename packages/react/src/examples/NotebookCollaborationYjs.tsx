/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { createRoot } from 'react-dom/client';
import { NotebookCollaborationExample } from './NotebookCollaborationExample';

/**
 * Collaboration on a Yjs room of `jupyter-collaboration`: the same two
 * notebooks, with the `yjs` backend.
 */
const NotebookCollaborationYjs = () => (
  <NotebookCollaborationExample
    backend="yjs"
    title="Notebook Collaboration — Yjs"
    requirement="Needs a Jupyter server with jupyter-collaboration; with jupyter-server-nbmodel, start it with --Extension.collaboration_backend=yjs."
    path="notebook-collaboration-yjs.ipynb"
  />
);

const div = document.createElement('div');
document.body.appendChild(div);
const root = createRoot(div);

root.render(<NotebookCollaborationYjs />);
