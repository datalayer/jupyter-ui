/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A widget replaced by another leaves the container: one widget is shown at a
 * time, in StrictMode too, where the mount effect runs twice.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { Widget } from '@lumino/widgets';
import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Lumino } from '../Lumino';

class NoResizeObserver {
  observe() {}
  disconnect() {}
}

describe('Lumino', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver =
      NoResizeObserver;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const named = (name: string) => {
    const widget = new Widget();
    widget.node.setAttribute('data-widget', name);
    return widget;
  };

  const shown = () =>
    Array.from(host.querySelectorAll('[data-widget]')).map(node =>
      node.getAttribute('data-widget')
    );

  for (const strict of [false, true]) {
    it(`shows the last widget alone${strict ? ', in StrictMode' : ''}`, async () => {
      const render = async (widget: Widget) => {
        const lumino = <Lumino>{widget}</Lumino>;
        await act(async () => {
          root.render(strict ? <StrictMode>{lumino}</StrictMode> : lumino);
        });
      };
      await render(named('first'));
      expect(shown()).toEqual(['first']);
      await render(named('second'));
      expect(shown()).toEqual(['second']);
      await render(named('third'));
      expect(shown()).toEqual(['third']);
    });
  }
});
