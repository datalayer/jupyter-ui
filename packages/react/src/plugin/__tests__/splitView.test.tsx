/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The split view: offered to who is signed in while a notebook in a room is
 * open; its second connection the same person under an id of its own; the
 * second side mounted while the view is split and only then, the first one
 * never made again; the people of a side list the local person first.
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
import { act, useContext, useEffect, type JSX } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react') as typeof import('react');
  return {
    __esModule: true,
    Box: ({ as = 'div', sx: _sx, children, ...rest }: any) =>
      react.createElement(as, rest, children),
  };
});
jest.mock('@primer/react', () => {
  const react = jest.requireActual('react') as typeof import('react');
  return {
    __esModule: true,
    Text: ({ sx: _sx, as = 'span', children, ...rest }: any) =>
      react.createElement(as, rest, children),
    ToggleSwitch: ({ checked, disabled, onClick, ...rest }: any) =>
      react.createElement('button', {
        role: 'switch',
        'aria-checked': String(!!checked),
        'aria-labelledby': rest['aria-labelledby'],
        disabled,
        onClick,
      }),
  };
});

import {
  collaboratorsOf,
  type ICollaboratorsAwareness,
} from '../../components/notebook/collaborators/collaborators';
import { NotebookCollaboratorsSelfContext } from '../../components/notebook/collaborators/NotebookCollaborators';
import { SplitView, SplitViewToggle } from '../SplitView';
import {
  SPLIT_VIEW_ID_SUFFIX,
  isSplitView,
  splitViewNotebookId,
  splitViewOffer,
  splitViewUser,
  type SplitViewOffer,
} from '../splitViewState';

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

describe('what the page offers', () => {
  it('nothing to who is not signed in, nor while no notebook is open', () => {
    expect(splitViewOffer({ signedIn: false, open: true, room: true })).toBe(
      'hidden'
    );
    expect(splitViewOffer({ signedIn: true, open: false, room: false })).toBe(
      'hidden'
    );
  });

  it('a toggle to who is signed in: switched only for a notebook in a room', () => {
    expect(splitViewOffer({ signedIn: true, open: true, room: true })).toBe(
      'available'
    );
    expect(splitViewOffer({ signedIn: true, open: true, room: false })).toBe(
      'unavailable'
    );
  });

  it('is split only while asked for and offered: signing out closes it', () => {
    expect(isSplitView(true, 'available')).toBe(true);
    expect(isSplitView(false, 'available')).toBe(false);
    expect(isSplitView(true, 'unavailable')).toBe(false);
    expect(isSplitView(true, 'hidden')).toBe(false);
  });
});

describe('the second connection', () => {
  it('is the same person under an id of its own', () => {
    const user = {
      id: 'u-ada',
      name: 'Ada Lovelace',
      color: '#8250df',
      avatarUrl: 'https://example.test/ada.png',
    };
    const second = splitViewUser(user);
    expect(second).toEqual({ ...user, id: `u-ada${SPLIT_VIEW_ID_SUFFIX}` });
    // The person given is not changed: the first connection keeps its id.
    expect(user.id).toBe('u-ada');
  });

  it('is shown by a Notebook with an id of its own', () => {
    const first = 'jupyter-react-server:a.ipynb';
    expect(splitViewNotebookId(first)).not.toBe(first);
    expect(splitViewNotebookId(first).startsWith(first)).toBe(true);
  });
});

describe('the people of a side', () => {
  const state = (username: string, name: string) => ({
    user: { username, name, display_name: name, color: '#8250df' },
  });
  const awareness: ICollaboratorsAwareness = {
    clientID: 0,
    getStates: () =>
      new Map([
        [0, state('u-ada', 'Ada')],
        [1, state(`u-ada${SPLIT_VIEW_ID_SUFFIX}`, 'Ada')],
        // Another tab of the first connection: the same person, not listed twice.
        [2, state('u-ada', 'Ada')],
      ]),
    on: () => undefined,
    off: () => undefined,
  };

  it('are the others only, the second connection among them', () => {
    expect(collaboratorsOf(awareness).map(each => each.id)).toEqual([
      `u-ada${SPLIT_VIEW_ID_SUFFIX}`,
    ]);
  });

  it('are two in a split view: the local person first, then the other connection', () => {
    expect(
      collaboratorsOf(awareness, { self: true }).map(each => each.id)
    ).toEqual(['u-ada', `u-ada${SPLIT_VIEW_ID_SUFFIX}`]);
  });
});

describe('the toggle', () => {
  const show = (
    offer: SplitViewOffer,
    checked: boolean,
    onChange: (checked: boolean) => void
  ) =>
    act(() =>
      root.render(
        <SplitViewToggle
          offer={offer}
          checked={checked}
          onChange={onChange}
          unavailable="This Jupyter server does not serve notebook rooms."
        />
      )
    );
  const toggle = () =>
    host.querySelector('[role="switch"]') as HTMLButtonElement | null;

  it('is not drawn when nothing is offered', () => {
    show('hidden', false, () => undefined);
    expect(host.textContent).toBe('');
  });

  it('is labelled "Split view" and asks for the other state', () => {
    const asked: boolean[] = [];
    show('available', false, checked => asked.push(checked));
    const labelled = toggle()!.getAttribute('aria-labelledby')!;
    expect(document.getElementById(labelled)!.textContent).toBe('Split view');
    act(() => toggle()!.click());
    show('available', true, checked => asked.push(checked));
    expect(toggle()!.getAttribute('aria-checked')).toBe('true');
    act(() => toggle()!.click());
    expect(asked).toEqual([true, false]);
  });

  it('is disabled, and says why, for a notebook in no room', () => {
    show('unavailable', false, () => undefined);
    expect(toggle()!.disabled).toBe(true);
    expect(
      host.querySelector('[data-split-view-toggle]')!.getAttribute('title')
    ).toBe('This Jupyter server does not serve notebook rooms.');
  });

  it('says nothing of a reason while it can be switched', () => {
    show('available', false, () => undefined);
    expect(toggle()!.disabled).toBe(false);
    expect(
      host.querySelector('[data-split-view-toggle]')!.hasAttribute('title')
    ).toBe(false);
  });
});

describe('the two sides', () => {
  const mounts = { first: 0, second: 0 };
  const unmounts = { first: 0, second: 0 };
  let listsSelf: boolean[] = [];

  const Side = ({ name }: { name: 'first' | 'second' }) => {
    const self = useContext(NotebookCollaboratorsSelfContext);
    listsSelf.push(self);
    useEffect(() => {
      mounts[name] += 1;
      return () => {
        unmounts[name] += 1;
      };
    }, [name]);
    return <span data-side={name} />;
  };

  const show = (split: boolean, second: () => JSX.Element) =>
    act(() =>
      root.render(
        <SplitView split={split} second={second}>
          <Side name="first" />
        </SplitView>
      )
    );

  beforeEach(() => {
    mounts.first = mounts.second = 0;
    unmounts.first = unmounts.second = 0;
    listsSelf = [];
  });

  it('off, the second side is neither made nor mounted', () => {
    const second = jest.fn(() => <Side name="second" />);
    show(false, second);
    expect(second).not.toHaveBeenCalled();
    expect(mounts).toEqual({ first: 1, second: 0 });
    expect(
      host.querySelector('[data-split-view]')!.getAttribute('data-split-view')
    ).toBe('off');
    expect(listsSelf.every(self => self === false)).toBe(true);
  });

  it('split, the second side is mounted and the first is not made again', () => {
    const second = () => <Side name="second" />;
    show(false, second);
    show(true, second);
    expect(mounts).toEqual({ first: 1, second: 1 });
    expect(unmounts).toEqual({ first: 0, second: 0 });
    expect(host.querySelectorAll('[data-split-view-side]').length).toBe(2);
    // Both sides list the local person too.
    expect(listsSelf.slice(-2)).toEqual([true, true]);
  });

  it('closed, the second side is unmounted and the first stays', () => {
    const second = () => <Side name="second" />;
    show(true, second);
    show(false, second);
    expect(mounts).toEqual({ first: 1, second: 1 });
    expect(unmounts).toEqual({ first: 0, second: 1 });
    expect(host.querySelector('[data-side="second"]')).toBeNull();
    expect(host.querySelector('[data-side="first"]')).not.toBeNull();
  });
});
