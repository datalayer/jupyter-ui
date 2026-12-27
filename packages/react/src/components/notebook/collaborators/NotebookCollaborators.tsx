/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useSyncExternalStore,
} from 'react';
import { Collaborators, type Collaborator } from '@datalayer/primer-addons';
import { useNotebookStore } from '../NotebookState';
import {
  collaboratorsOf,
  sameCollaborators,
  type ICollaboratorsAwareness,
} from './collaborators';

const NOBODY: Collaborator[] = [];
const noop = () => undefined;

/**
 * Whether the people of a notebook list the local person too, first: on in
 * a split view, where each side shows both connections of the one person.
 * Elsewhere the list is of the others only.
 */
export const NotebookCollaboratorsSelfContext = createContext(false);

/**
 * The others in a notebook, whatever its collaboration backend: read from
 * the awareness of its shared model. Empty for a notebook that is not
 * shared. Re-renders when someone joins, leaves or changes identity, not
 * when a caret moves.
 *
 * Under {@link NotebookCollaboratorsSelfContext}, the local person is
 * listed first.
 *
 * @param notebookId The `id` of the `Notebook` component
 */
export function useNotebookCollaborators(notebookId: string): Collaborator[] {
  const model = useNotebookStore(
    state => state.notebooks.get(notebookId)?.model
  );
  const awareness = (
    model?.sharedModel as { awareness?: ICollaboratorsAwareness } | undefined
  )?.awareness;
  const self = useContext(NotebookCollaboratorsSelfContext);
  const last = useRef<Collaborator[]>(NOBODY);
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!awareness) {
        return noop;
      }
      awareness.on('change', onChange);
      return () => awareness.off('change', onChange);
    },
    [awareness]
  );
  const snapshot = useCallback(() => {
    const next = awareness ? collaboratorsOf(awareness, { self }) : NOBODY;
    if (!sameCollaborators(last.current, next)) {
      last.current = next;
    }
    return last.current;
  }, [awareness, self]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export type INotebookCollaboratorsProps = {
  /**
   * Notebook whose collaborators are shown.
   */
  notebookId: string;
  /**
   * How many avatars are drawn before the "+N" chip.
   */
  max?: number;
  /**
   * An avatar's edge, in pixels.
   */
  size?: number;
};

/**
 * The avatars of the others in a notebook. Draws nothing while alone.
 */
export function NotebookCollaborators(props: INotebookCollaboratorsProps) {
  const { notebookId, max, size } = props;
  const collaborators = useNotebookCollaborators(notebookId);
  if (collaborators.length === 0) {
    return null;
  }
  return <Collaborators collaborators={collaborators} max={max} size={size} />;
}

export default NotebookCollaborators;
