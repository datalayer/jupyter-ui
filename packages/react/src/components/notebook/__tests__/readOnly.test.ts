/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A notebook the model says read-only has read-only cells — what a viewer
 * of a shared document gets, whose cells cannot say it in their metadata.
 */

import { describe, expect, it } from '@jest/globals';
import { followReadOnly, type IReadOnlyPanel } from '../readOnly';

const signal = <T>() => {
  const slots = new Set<(sender: unknown, value: T) => void>();
  return {
    connect: (slot: (sender: unknown, value: T) => void) => slots.add(slot),
    disconnect: (slot: (sender: unknown, value: T) => void) =>
      slots.delete(slot),
    emit: (value: T) => slots.forEach(slot => slot(null, value)),
    size: () => slots.size,
  };
};

const cell = (editable?: boolean) => ({
  readOnly: editable === false,
  model: { getMetadata: (_key: string) => editable },
});

const panel = (readOnly: boolean, cells = [cell(), cell(false)]) => {
  const stateChanged = signal<{ name: string }>();
  const modelContentChanged = signal<void>();
  const model = { readOnly, stateChanged };
  const value = {
    isDisposed: false,
    content: { model, widgets: cells, modelContentChanged },
  };
  return {
    panel: value as unknown as IReadOnlyPanel,
    value,
    model,
    cells,
    setReadOnly: (next: boolean) => {
      model.readOnly = next;
      stateChanged.emit({ name: 'readOnly' });
    },
    stateChanged,
    modelContentChanged,
  };
};

describe('followReadOnly', () => {
  it('leaves an editable notebook as its cells say', () => {
    const { panel: target, cells } = panel(false);
    followReadOnly(target);
    expect(cells.map(c => c.readOnly)).toEqual([false, true]);
  });

  it('makes every cell of a read-only notebook read-only, the ones added later too', () => {
    const { panel: target, cells, modelContentChanged } = panel(true);
    followReadOnly(target);
    expect(cells.map(c => c.readOnly)).toEqual([true, true]);
    cells.push(cell());
    modelContentChanged.emit();
    expect(cells.map(c => c.readOnly)).toEqual([true, true, true]);
  });

  it('follows the access: read-only when it is lowered, editable when it is raised', () => {
    const { panel: target, cells, setReadOnly, stateChanged } = panel(false);
    followReadOnly(target);
    setReadOnly(true);
    expect(cells.map(c => c.readOnly)).toEqual([true, true]);
    setReadOnly(false);
    // The cell its metadata locks stays locked.
    expect(cells.map(c => c.readOnly)).toEqual([false, true]);
    // Another change of the model is not its concern.
    cells[0].readOnly = true;
    stateChanged.emit({ name: 'dirty' });
    expect(cells[0].readOnly).toBe(true);
  });

  it('stops following', () => {
    const {
      panel: target,
      cells,
      setReadOnly,
      stateChanged,
      modelContentChanged,
    } = panel(false);
    const stop = followReadOnly(target);
    stop();
    expect(stateChanged.size()).toBe(0);
    expect(modelContentChanged.size()).toBe(0);
    setReadOnly(true);
    expect(cells.map(c => c.readOnly)).toEqual([false, true]);
  });

  it('does nothing on a disposed panel or without a model', () => {
    const { panel: target, value, cells, setReadOnly } = panel(false);
    followReadOnly(target);
    value.isDisposed = true;
    setReadOnly(true);
    expect(cells.map(c => c.readOnly)).toEqual([false, true]);
    const none = {
      isDisposed: false,
      content: {
        model: null,
        widgets: [],
        modelContentChanged: signal<void>(),
      },
    };
    expect(() =>
      followReadOnly(none as unknown as IReadOnlyPanel)()
    ).not.toThrow();
  });
});
