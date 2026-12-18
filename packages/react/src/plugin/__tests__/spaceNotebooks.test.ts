/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A notebook of the reader's spaces, opened here: shown under `space/<id>`,
 * saved back when the request can write, a copy when it cannot, refused when
 * it is not nbformat.
 */

import { beforeEach, describe, expect, it } from '@jest/globals';
import type { OpenArtifactRequest } from '@datalayer/reactor';
import {
  SPACE_FOLDER,
  closeNotebook,
  configureNotebooks,
  getNotebooksState,
  notebooksStore,
  openSpaceNotebook,
} from '../store';

const nbformat = {
  cells: [{ cell_type: 'markdown', metadata: {}, source: '# Churn' }],
  metadata: {},
  nbformat: 4,
  nbformat_minor: 5,
};

const request = (
  content: unknown,
  write?: (value: unknown) => Promise<void>
): OpenArtifactRequest => ({
  id: 'nb1',
  type: 'notebook',
  name: 'Churn analysis',
  location: { id: 's1', name: 'Research', handle: 'research' },
  source: 'datalayer',
  content: { read: async () => content, write },
});

describe('a notebook of a space', () => {
  beforeEach(async () => {
    configureNotebooks({ backendUrl: 'http://127.0.0.1:8796' });
    await closeNotebook();
    notebooksStore.setState({ content: undefined, openError: undefined });
  });

  it('opens under the space folder, saved back to its space', async () => {
    await openSpaceNotebook(request(nbformat, async () => undefined));
    const state = getNotebooksState();
    expect(state.open).toBe(`${SPACE_FOLDER}/nb1`);
    expect(state.content).toEqual(nbformat);
    expect(state.space).toEqual({
      title: 'Churn analysis',
      name: 'Research',
      artifact: 'nb1',
      saves: true,
    });
  });

  it('is not read again when it is already the open notebook', async () => {
    await openSpaceNotebook(request(nbformat, async () => undefined));
    const again = request({ cells: [], nbformat: 4 }, async () => undefined);
    const read = jest.spyOn(again.content, 'read');
    await openSpaceNotebook(again);
    expect(read).not.toHaveBeenCalled();
    expect(getNotebooksState().content).toEqual(nbformat);
  });

  it('opens a copy when the request cannot write', async () => {
    await openSpaceNotebook(request(nbformat));
    expect(getNotebooksState().space?.saves).toBe(false);
  });

  it('refuses what is not nbformat, and keeps the page as it was', async () => {
    await expect(
      openSpaceNotebook(request({ root: {} }, async () => undefined))
    ).rejects.toThrow('not nbformat');
    expect(getNotebooksState().open).toBeUndefined();
    expect(getNotebooksState().space).toBeUndefined();
  });

  it('forgets its space once closed', async () => {
    await openSpaceNotebook(request(nbformat, async () => undefined));
    await closeNotebook();
    expect(getNotebooksState().space).toBeUndefined();
    expect(getNotebooksState().open).toBeUndefined();
  });
});
