/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The split view, drawn: its toggle, and the two sides.
 *
 * The first side is what the page shows anyway, and stays mounted where it
 * is when the view splits and when it closes: its notebook and its
 * connection are not made again. The second side is made when the view
 * splits and unmounted when it closes: off, it costs nothing.
 *
 * Split, the people of each side list the local person too
 * (`NotebookCollaboratorsSelfContext`).
 *
 * @module plugin/SplitView
 */

import type { JSX, ReactNode } from 'react';
import { useId } from 'react';
import { Text, ToggleSwitch } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { NotebookCollaboratorsSelfContext } from '../components/notebook/collaborators/NotebookCollaborators';
import type { SplitViewOffer } from './splitViewState';

export type SplitViewToggleProps = {
  /** What the page offers: nothing is drawn when `hidden`. */
  offer: SplitViewOffer;
  /** The view is split. */
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Why it cannot be switched, when `unavailable`. */
  unavailable: string;
};

export function SplitViewToggle({
  offer,
  checked,
  onChange,
  unavailable,
}: SplitViewToggleProps): JSX.Element | null {
  const label = useId();
  if (offer === 'hidden') {
    return null;
  }
  return (
    <Box
      data-split-view-toggle={offer}
      title={offer === 'unavailable' ? unavailable : undefined}
      style={{ display: 'flex', alignItems: 'center', gap: 8 }}
    >
      <Text id={label} sx={{ fontSize: 1, color: 'fg.muted' }}>
        Split view
      </Text>
      <ToggleSwitch
        size="small"
        aria-labelledby={label}
        checked={checked}
        disabled={offer === 'unavailable'}
        onClick={() => onChange(!checked)}
        statusLabelPosition="end"
      />
    </Box>
  );
}

export type SplitViewProps = {
  /** The view is split. */
  split: boolean;
  /** The second side: called, and mounted, only while the view is split. */
  second: () => ReactNode;
  /** The first side: what the page shows without a split. */
  children: ReactNode;
};

export function SplitView({
  split,
  second,
  children,
}: SplitViewProps): JSX.Element {
  // A notebook scrolls within its own height: a side only keeps its column.
  const side = split ? ({ minWidth: 0 } as const) : undefined;
  return (
    <NotebookCollaboratorsSelfContext.Provider value={split}>
      <Box
        data-split-view={split ? 'on' : 'off'}
        style={
          split
            ? {
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                gap: 16,
              }
            : undefined
        }
      >
        <Box data-split-view-side="first" style={side}>
          {children}
        </Box>
        {split && (
          <Box
            data-split-view-side="second"
            style={{
              ...side,
              paddingLeft: 16,
              borderLeft: '1px solid var(--borderColor-default)',
            }}
          >
            {second()}
          </Box>
        )}
      </Box>
    </NotebookCollaboratorsSelfContext.Provider>
  );
}
