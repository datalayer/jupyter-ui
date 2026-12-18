/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The served directory's notebooks: as cards on the page with none open, as
 * a list in the sidebar.
 *
 * @module plugin/NotebooksList
 */

import type { FormEvent, JSX, KeyboardEvent } from 'react';
import { useState } from 'react';
import {
  Button,
  Flash,
  FormControl,
  Heading,
  Spinner,
  Text,
  TextInput,
} from '@primer/react';
import { Box, Card } from '@datalayer/primer-addons';
import { FileIcon, PlusIcon, SyncIcon } from '@primer/octicons-react';
import {
  createNotebook,
  loadNotebooks,
  openNotebook,
  useNotebooksState,
  type NotebookEntry,
} from './store';

const ago = (iso: string): string => {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
};

/** Open a notebook; a failure is said by the page, from the store. */
const open = (path: string): void => {
  void openNotebook(path).catch(() => undefined);
};

/** One notebook as a card: its folder, title or name, cells and last change; a press opens it. */
const NotebookCard = ({ entry }: { entry: NotebookEntry }): JSX.Element => (
  <Card
    role="button"
    tabIndex={0}
    aria-label={entry.path}
    onClick={() => open(entry.path)}
    onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open(entry.path);
      }
    }}
    interactive
    border
    shadow="none"
    display="flex"
    flexDirection="column"
    gap={1}
    p={3}
    minWidth={0}
    overflow="hidden"
  >
    <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
      {entry.folder || '\u00a0'}
    </Text>
    <Text
      sx={{ fontSize: 2, fontWeight: 'semibold', overflowWrap: 'anywhere' }}
    >
      {entry.title ?? entry.name}
    </Text>
    {entry.title ? (
      <Text sx={{ fontSize: 1, color: 'fg.muted', overflowWrap: 'anywhere' }}>
        {entry.name}
      </Text>
    ) : null}
    <Text sx={{ fontSize: 0, color: 'fg.muted', mt: 1 }}>
      {entry.cells === null ? '' : `${entry.cells} cells · `}
      {ago(entry.modified)}
    </Text>
  </Card>
);

/** A path for a new notebook, then the notebook. */
const NewNotebook = ({ onDone }: { onDone: () => void }): JSX.Element => {
  const [path, setPath] = useState('untitled.ipynb');
  const [error, setError] = useState<string>();
  const submit = async () => {
    const wanted = path.trim().endsWith('.ipynb')
      ? path.trim()
      : `${path.trim()}.ipynb`;
    try {
      await createNotebook(wanted);
      onDone();
    } catch (failure) {
      setError((failure as Error).message);
    }
  };
  return (
    <Box
      as="form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit();
      }}
      sx={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 2,
        flexWrap: 'wrap',
        mb: 3,
      }}
    >
      <FormControl>
        <FormControl.Label>Path of the new notebook</FormControl.Label>
        <TextInput
          autoFocus
          value={path}
          onChange={event => setPath(event.target.value)}
        />
        {error ? (
          <FormControl.Validation variant="error">
            {error}
          </FormControl.Validation>
        ) : null}
      </FormControl>
      <Button type="submit" variant="primary">
        Create
      </Button>
      <Button onClick={onDone}>Cancel</Button>
    </Box>
  );
};

/** The page with no notebook open: what is in the directory, and a way to start one. */
export const NotebooksList = (): JSX.Element => {
  const { entries, loading, error, openError, directory } = useNotebooksState();
  const [creating, setCreating] = useState(false);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 3,
          mb: 1,
        }}
      >
        <Heading sx={{ fontSize: 4, fontWeight: 'bold', mb: 1 }}>
          Notebooks
        </Heading>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button
            leadingVisual={SyncIcon}
            onClick={() => void loadNotebooks().catch(() => undefined)}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            leadingVisual={PlusIcon}
            onClick={() => setCreating(true)}
          >
            New notebook
          </Button>
        </Box>
      </Box>
      <Text
        sx={{
          color: 'fg.muted',
          display: 'block',
          mb: 3,
          overflowWrap: 'anywhere',
        }}
      >
        {directory ? `The notebooks of ${directory}. ` : ''}
        {entries.length > 0
          ? 'Open one to edit and run it.'
          : loading
            ? ''
            : 'There is no notebook here yet; start a new one.'}
      </Text>
      {creating ? <NewNotebook onDone={() => setCreating(false)} /> : null}
      {error ? (
        <Flash variant="danger" sx={{ mb: 3 }}>
          The notebooks could not be listed: {error}
        </Flash>
      ) : null}
      {openError ? (
        <Flash variant="danger" sx={{ mb: 3 }}>
          {openError}
        </Flash>
      ) : null}
      {loading && entries.length === 0 ? <Spinner size="medium" /> : null}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: 3,
        }}
      >
        {entries.map(entry => (
          <NotebookCard key={entry.path} entry={entry} />
        ))}
      </Box>
    </Box>
  );
};

/** The sidebar's list: one line per notebook, the open one marked. */
export const NotebooksSidebar = (): JSX.Element => {
  const { entries, open: opened } = useNotebooksState();
  return (
    <Box
      as="nav"
      aria-label="Notebooks"
      sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 3 }}
    >
      <Text
        sx={{
          fontSize: 0,
          fontWeight: 'bold',
          color: 'fg.muted',
          textTransform: 'uppercase',
          mb: 1,
        }}
      >
        Notebooks
      </Text>
      {entries.length === 0 ? (
        <Text sx={{ fontSize: 1, color: 'fg.muted' }}>
          None in this directory.
        </Text>
      ) : null}
      {entries.map(entry => (
        <Button
          key={entry.path}
          variant="invisible"
          size="small"
          alignContent="start"
          leadingVisual={FileIcon}
          aria-current={entry.path === opened ? 'page' : undefined}
          onClick={() => open(entry.path)}
          title={entry.path}
          sx={{
            fontWeight: entry.path === opened ? 'bold' : 'normal',
            bg: entry.path === opened ? 'accent.subtle' : undefined,
            '& [data-component="text"]': {
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            },
          }}
          block
        >
          {entry.path}
        </Button>
      ))}
    </Box>
  );
};
