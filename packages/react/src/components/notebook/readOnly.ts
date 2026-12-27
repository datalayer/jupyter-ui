/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { NotebookPanel } from '@jupyterlab/notebook';

/** What `followReadOnly` reads of a notebook panel. */
export type IReadOnlyPanel = Pick<NotebookPanel, 'isDisposed'> & {
  content: Pick<
    NotebookPanel['content'],
    'model' | 'widgets' | 'modelContentChanged'
  >;
};

/**
 * Keep the cells of a panel as its model says: read-only while
 * `model.readOnly` is true, editable again when it is not.
 *
 * `model.readOnly` alone disables the commands of the notebook; an editor
 * is read-only when its cell is. A local document says it in the metadata
 * of its cells (`editable: false`); a shared document a viewer may not
 * write to cannot, so its cells are told here. A cell its own metadata
 * locks stays locked.
 *
 * @returns What stops following
 */
export function followReadOnly(panel: IReadOnlyPanel): () => void {
  const model = panel.content.model;
  if (!model) {
    return () => undefined;
  }
  let applied = false;
  const apply = (): void => {
    if (panel.isDisposed) {
      return;
    }
    const readOnly = model.readOnly;
    if (!readOnly && !applied) {
      // Never made read-only here: the cells are as their metadata says.
      return;
    }
    applied = readOnly;
    for (const cell of panel.content.widgets) {
      cell.readOnly = readOnly || cell.model.getMetadata('editable') === false;
    }
  };
  const onStateChanged = (_sender: unknown, change: { name: string }): void => {
    if (change.name === 'readOnly') {
      apply();
    }
  };
  // A cell added while read-only (by a collaborator) is read-only too.
  const onContentChanged = (): void => {
    if (model.readOnly) {
      apply();
    }
  };
  model.stateChanged.connect(onStateChanged);
  panel.content.modelContentChanged.connect(onContentChanged);
  apply();
  return () => {
    model.stateChanged.disconnect(onStateChanged);
    panel.content.modelContentChanged.disconnect(onContentChanged);
  };
}
