/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The indicator of a kernel nobody gave a variant says nothing of variants:
 * no badge, no row in its details, no Marimo word. A variant that was given
 * is shown, beside the label and in the details.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react') as typeof import('react');
  return {
    Box: react.forwardRef(({ sx: _sx, as, children, ...rest }: any, ref: any) =>
      react.createElement(as ?? 'div', { ...rest, ref }, children)
    ),
  };
});
jest.mock('@primer/react', () => {
  const react = jest.requireActual('react') as typeof import('react');
  const plain = (tag: string) =>
    react.forwardRef(
      ({ sx: _sx, as, children, variant: _v, ...rest }: any, ref: any) =>
        react.createElement(as ?? tag, { ...rest, ref }, children)
    );
  return { Button: plain('button'), Link: plain('a'), Text: plain('span') };
});

import { KernelIndicator } from '../KernelIndicator';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** Everything a person or a screen reader gets: text, labels, titles. */
function shown(): string {
  const parts = [document.body.textContent ?? ''];
  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
      const value = element.getAttribute(name);
      if (value) {
        parts.push(value);
      }
    }
  }
  return parts.join('\n');
}

function openDetails() {
  const trigger = host.querySelector('button') as HTMLButtonElement;
  act(() => {
    trigger.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  });
  expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
}

describe('KernelIndicator', () => {
  it('shows no variant and no Marimo word by default', () => {
    act(() =>
      root.render(<KernelIndicator label="Kernel" state="connected-idle" />)
    );
    expect(shown()).not.toMatch(/marimo|variant/i);
    openDetails();
    const text = shown();
    expect(text).toContain('State');
    expect(text).not.toMatch(/marimo|variant/i);
  });

  it('shows no variant for the default one, named', () => {
    act(() =>
      root.render(
        <KernelIndicator
          label="Kernel"
          state="connected-idle"
          variant="jupyter"
        />
      )
    );
    openDetails();
    expect(shown()).not.toMatch(/marimo|variant/i);
  });

  it('shows a variant that was given', () => {
    act(() =>
      root.render(
        <KernelIndicator
          label="Kernel"
          state="connected-idle"
          variant="reactive-x"
        />
      )
    );
    expect(host.textContent).toContain('reactive-x');
    openDetails();
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Variant');
    expect(dialog?.textContent).toContain('reactive-x');
  });
});
