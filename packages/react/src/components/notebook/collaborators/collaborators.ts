/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import type { Collaborator } from '@datalayer/primer-addons';

/**
 * The part of a shared model's awareness the collaborators are read from:
 * what a Yjs awareness is, and what a Loro notebook gives in its shape.
 */
export interface ICollaboratorsAwareness {
  readonly clientID: number;
  getStates(): Map<number, { user?: unknown; [field: string]: unknown }>;
  on(event: 'change', listener: () => void): void;
  off(event: 'change', listener: () => void): void;
}

type AwarenessUser = {
  username?: string;
  name?: string;
  display_name?: string;
  color?: string;
  avatar_url?: string;
};

const DEFAULT_COLOR = '#0969da';

const idOf = (user: AwarenessUser): string | undefined =>
  user.username || user.display_name || user.name;

const collaboratorOf = (id: string, user: AwarenessUser): Collaborator => ({
  id,
  name: user.display_name || user.name || user.username || id,
  color: user.color || DEFAULT_COLOR,
  ...(user.avatar_url ? { avatarUrl: user.avatar_url } : {}),
});

/**
 * The others in a notebook, one entry per user: one avatar per person,
 * however many tabs they have open. The local user is never in it, nor
 * through another of its tabs. Ordered by name.
 *
 * With `self`, the local user is listed too, first: what each side of a
 * split view shows, where both connections are of the one person.
 */
export function collaboratorsOf(
  awareness: ICollaboratorsAwareness,
  options: { self?: boolean } = {}
): Collaborator[] {
  const states = awareness.getStates();
  const local = states.get(awareness.clientID)?.user as
    AwarenessUser | undefined;
  const localId = local ? idOf(local) : undefined;
  const collaborators = new Map<string, Collaborator>();
  states.forEach((state, clientID) => {
    const user = state.user as AwarenessUser | undefined;
    if (clientID === awareness.clientID || !user) {
      return;
    }
    const id = idOf(user);
    if (!id || id === localId || collaborators.has(id)) {
      return;
    }
    collaborators.set(id, collaboratorOf(id, user));
  });
  const others = Array.from(collaborators.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  return options.self && local && localId
    ? [collaboratorOf(localId, local), ...others]
    : others;
}

/** Whether two lists show the same people: a presence change that moves a caret redraws nothing. */
export function sameCollaborators(
  a: Collaborator[],
  b: Collaborator[]
): boolean {
  return (
    a.length === b.length &&
    a.every((collaborator, index) => {
      const other = b[index];
      return (
        collaborator.id === other.id &&
        collaborator.name === other.name &&
        collaborator.color === other.color &&
        collaborator.avatarUrl === other.avatarUrl
      );
    })
  );
}
