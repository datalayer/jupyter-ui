/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The split view of a notebook's room: the same notebook open twice on one
 * page, side by side, each side with its own connection to the room, so one
 * signed-in person sees what two collaborators see of each other.
 *
 * The room's presence counts one person per user id, whatever their tabs,
 * and never lists the local person. The second connection is therefore
 * somebody else for the room: the same name, colour and avatar under an id
 * of its own. Each side then lists the other, and paints its caret and its
 * selection, through the path any two collaborators take.
 *
 * No CRDT is loaded here: what the page's header and its tests read.
 *
 * @module plugin/splitViewState
 */

/** Who somebody is in a room: what its presence publishes of them. */
export type NotebookRoomUser = {
  id: string;
  name: string;
  color: string;
  avatarUrl?: string;
};

/** What follows the person's id in the id of their second connection. */
export const SPLIT_VIEW_ID_SUFFIX = '#split-view';

/** Who the second connection is in the room: the same person, told apart by its id alone. */
export const splitViewUser = (user: NotebookRoomUser): NotebookRoomUser => ({
  ...user,
  id: `${user.id}${SPLIT_VIEW_ID_SUFFIX}`,
});

/**
 * The id of the second side's `Notebook`: its own, so the notebook store,
 * the commands and the agent's tools keep working on the first side's. The
 * room is not found by it: both sides are given the room itself.
 */
export const splitViewNotebookId = (id: string): string =>
  `${id}${SPLIT_VIEW_ID_SUFFIX}`;

/**
 * What the page offers of the split view: no toggle (`hidden`: nobody is
 * signed in, or no notebook is open), a toggle that cannot be switched
 * (`unavailable`: the open notebook is in no room) or one that can
 * (`available`).
 */
export type SplitViewOffer = 'hidden' | 'unavailable' | 'available';

export const splitViewOffer = (page: {
  /** Somebody is signed in. */
  signedIn: boolean;
  /** A notebook is open. */
  open: boolean;
  /** The open notebook is in a room. */
  room: boolean;
}): SplitViewOffer =>
  !page.signedIn || !page.open
    ? 'hidden'
    : page.room
      ? 'available'
      : 'unavailable';

/** Whether the view is split: asked for, and offered now. */
export const isSplitView = (wanted: boolean, offer: SplitViewOffer): boolean =>
  wanted && offer === 'available';
