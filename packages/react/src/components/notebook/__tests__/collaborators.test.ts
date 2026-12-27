/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Who else is in a notebook, read from the awareness of its shared model:
 * the same for a Yjs awareness and for the one a Loro notebook gives.
 */

import { describe, expect, it } from '@jest/globals';
import { LoroAwareness } from '@datalayer/loro-sync/jupyter';
import {
  collaboratorsOf,
  sameCollaborators,
  type ICollaboratorsAwareness,
} from '../collaborators/collaborators';

const awareness = (
  clientID: number,
  states: Array<[number, Record<string, unknown>]>
): ICollaboratorsAwareness => ({
  clientID,
  getStates: () => new Map(states),
  on: () => undefined,
  off: () => undefined,
});

const user = (username: string, display_name: string, color = '#0969da') => ({
  user: { username, name: display_name, display_name, color },
});

describe('collaboratorsOf', () => {
  it('is empty while alone, and for clients that said no user', () => {
    expect(collaboratorsOf(awareness(1, [[1, user('ada', 'Ada')]]))).toEqual(
      []
    );
    expect(
      collaboratorsOf(
        awareness(1, [
          [1, user('ada', 'Ada')],
          [2, {}],
        ])
      )
    ).toEqual([]);
    expect(collaboratorsOf(awareness(1, []))).toEqual([]);
  });

  it('gives the others, one per person, never the local user, ordered by name', () => {
    const others = collaboratorsOf(
      awareness(1, [
        [1, user('ada', 'Ada Lovelace')],
        [2, user('linus', 'Linus', '#1a7f37')],
        // Another tab of the local user.
        [3, user('ada', 'Ada Lovelace')],
        [
          4,
          {
            user: {
              username: 'grace',
              display_name: 'Grace Hopper',
              color: '#bf3989',
              avatar_url: 'https://a/g.png',
            },
          },
        ],
        // Two tabs of one collaborator.
        [5, user('linus', 'Linus', '#1a7f37')],
      ])
    );
    expect(others).toEqual([
      {
        id: 'grace',
        name: 'Grace Hopper',
        color: '#bf3989',
        avatarUrl: 'https://a/g.png',
      },
      { id: 'linus', name: 'Linus', color: '#1a7f37' },
    ]);
  });

  it('reads the awareness a Loro notebook gives', () => {
    const loro = new LoroAwareness('peer-1');
    loro.setLocalStateField('user', user('ada', 'Ada').user);
    expect(collaboratorsOf(loro as unknown as ICollaboratorsAwareness)).toEqual(
      []
    );
    loro.destroy();
  });
});

describe('sameCollaborators', () => {
  it('tells a change of people from a change of nothing', () => {
    const a = [{ id: 'grace', name: 'Grace', color: '#bf3989' }];
    expect(sameCollaborators(a, [{ ...a[0] }])).toBe(true);
    expect(sameCollaborators(a, [])).toBe(false);
    expect(sameCollaborators(a, [{ ...a[0], color: '#000' }])).toBe(false);
    expect(sameCollaborators(a, [{ ...a[0], name: 'Grace Hopper' }])).toBe(
      false
    );
  });
});
