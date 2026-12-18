/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The served directory's notebooks, and the examples that come with the
 * command: as two sections of cards on the page with none open, as two
 * groups in the sidebar. An example opens as a copy in the directory.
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
  Select,
  Spinner,
  Text,
  TextInput,
} from '@primer/react';
import { Box, Card } from '@datalayer/primer-addons';
import {
  BookIcon,
  FileIcon,
  LightBulbIcon,
  PlusIcon,
  SyncIcon,
} from '@primer/octicons-react';
import {
  createNotebook,
  loadNotebooks,
  openExample,
  openNotebook,
  notebooksStore,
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

/** Open a copy of an example; a failure is said by the page, from the store. */
const openCopy = (name: string): void => {
  void openExample(name).catch(error =>
    notebooksStore.setState({
      openError: String((error as Error).message ?? error),
    })
  );
};

/** Press on Enter or Space, as a button does. */
const pressed =
  (action: () => void) =>
  (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      action();
    }
  };

/** A section's heading and the line that says what it holds. */
const SectionHeading = ({
  title,
  lead,
}: {
  title: string;
  lead: string;
}): JSX.Element => (
  <Box sx={{ mt: 4, mb: 2 }}>
    <Heading as="h3" sx={{ fontSize: 2, fontWeight: 'semibold' }}>
      {title}
    </Heading>
    <Text sx={{ fontSize: 1, color: 'fg.muted' }}>{lead}</Text>
  </Box>
);

const CARDS = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
  gap: 3,
} as const;

/** One example as a card: its title, file name and cells; a press opens a copy of it. */
const ExampleCard = ({ entry }: { entry: NotebookEntry }): JSX.Element => (
  <Card
    role="button"
    tabIndex={0}
    aria-label={`Open a copy of the example ${entry.title ?? entry.name}`}
    onClick={() => openCopy(entry.path)}
    onKeyDown={pressed(() => openCopy(entry.path))}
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
    <Text
      sx={{
        fontSize: 0,
        color: 'fg.muted',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
      }}
    >
      <LightBulbIcon size={12} /> Example
    </Text>
    <Text
      sx={{ fontSize: 2, fontWeight: 'semibold', overflowWrap: 'anywhere' }}
    >
      {entry.title ?? entry.name}
    </Text>
    <Text sx={{ fontSize: 1, color: 'fg.muted', overflowWrap: 'anywhere' }}>
      {entry.name}
    </Text>
    <Text sx={{ fontSize: 0, color: 'fg.muted', mt: 1 }}>
      {entry.cells === null ? '' : `${entry.cells} cells · `}
      opens a copy in this directory
    </Text>
  </Card>
);

/** One notebook as a card: its folder, title or name, cells and last change; a press opens it. */
const NotebookCard = ({ entry }: { entry: NotebookEntry }): JSX.Element => (
  <Card
    role="button"
    tabIndex={0}
    aria-label={entry.path}
    onClick={() => open(entry.path)}
    onKeyDown={pressed(() => open(entry.path))}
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

/** A path for a new notebook and what it starts from, then the notebook. */
const NewNotebook = ({
  examples,
  onDone,
}: {
  examples: NotebookEntry[];
  onDone: () => void;
}): JSX.Element => {
  const [path, setPath] = useState('untitled.ipynb');
  // The example the notebook starts as, by its file name; empty: an empty notebook.
  const [example, setExample] = useState('');
  const [error, setError] = useState<string>();
  const submit = async () => {
    const wanted = path.trim().endsWith('.ipynb')
      ? path.trim()
      : `${path.trim()}.ipynb`;
    try {
      await createNotebook(wanted, example || undefined);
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
      {examples.length > 0 ? (
        <FormControl>
          <FormControl.Label>Start from</FormControl.Label>
          <Select
            value={example}
            onChange={event => setExample(event.target.value)}
          >
            <Select.Option value="">An empty notebook</Select.Option>
            {examples.map(entry => (
              <Select.Option key={entry.path} value={entry.path}>
                {`Example: ${entry.title || entry.path}`}
              </Select.Option>
            ))}
          </Select>
        </FormControl>
      ) : null}
      <Button type="submit" variant="primary">
        Create
      </Button>
      <Button onClick={onDone}>Cancel</Button>
    </Box>
  );
};

/** The directory with no notebook in it: where to start. */
const EmptyDirectory = ({
  examples,
  onNew,
}: {
  examples: number;
  onNew: () => void;
}): JSX.Element => (
  <Card
    border
    shadow="none"
    p={4}
    display="flex"
    flexDirection="column"
    alignItems="flex-start"
    gap={2}
  >
    <Box sx={{ color: 'fg.muted' }}>
      <BookIcon size={24} />
    </Box>
    <Text sx={{ fontSize: 2, fontWeight: 'semibold' }}>
      No notebook in this directory yet
    </Text>
    <Text sx={{ fontSize: 1, color: 'fg.muted', maxWidth: 560 }}>
      {examples > 0
        ? 'Start from an example below: a copy of it is written here, so its code runs beside your files. Or start an empty one.'
        : 'Start an empty one: it is written here, so its code runs beside your files.'}
    </Text>
    <Button leadingVisual={PlusIcon} onClick={onNew}>
      New notebook
    </Button>
  </Card>
);

/** The page with no notebook open: what is in the directory, the examples, and a way to start one. */
export const NotebooksList = (): JSX.Element => {
  const { entries, examples, loading, error, openError, directory } =
    useNotebooksState();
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
            : 'Start from an example, or a new one.'}
      </Text>
      {creating ? (
        <NewNotebook examples={examples} onDone={() => setCreating(false)} />
      ) : null}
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
      <SectionHeading
        title="This directory"
        lead={
          entries.length === 1
            ? 'One notebook.'
            : `${entries.length} notebooks.`
        }
      />
      {entries.length === 0 && !loading && !error ? (
        <EmptyDirectory
          examples={examples.length}
          onNew={() => setCreating(true)}
        />
      ) : (
        <Box sx={CARDS}>
          {entries.map(entry => (
            <NotebookCard key={entry.path} entry={entry} />
          ))}
        </Box>
      )}
      {examples.length > 0 ? (
        <>
          <SectionHeading
            title="Examples"
            lead="They come with jupyter-react. Opening one writes a copy in this directory, under a free name: the example stays as it is."
          />
          <Box sx={CARDS}>
            {examples.map(entry => (
              <ExampleCard key={entry.path} entry={entry} />
            ))}
          </Box>
        </>
      ) : null}
    </Box>
  );
};

/** A group's label in the sidebar. */
const GroupLabel = ({ children }: { children: string }): JSX.Element => (
  <Text
    sx={{
      fontSize: 0,
      fontWeight: 'bold',
      color: 'fg.muted',
      textTransform: 'uppercase',
      mt: 2,
      mb: 1,
    }}
  >
    {children}
  </Text>
);

const LINE = {
  '& [data-component="text"]': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
} as const;

/** The sidebar's lists: the directory's notebooks, the open one marked, then the examples. */
export const NotebooksSidebar = (): JSX.Element => {
  const { entries, examples, open: opened } = useNotebooksState();
  return (
    <Box
      as="nav"
      aria-label="Notebooks"
      sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 3 }}
    >
      <GroupLabel>This directory</GroupLabel>
      {entries.length === 0 ? (
        <Text sx={{ fontSize: 1, color: 'fg.muted', px: 2 }}>
          {examples.length > 0
            ? 'No notebook yet: open an example below, or start a new one.'
            : 'No notebook yet: start a new one.'}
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
            ...LINE,
          }}
          block
        >
          {entry.path}
        </Button>
      ))}
      {examples.length > 0 ? (
        <>
          <GroupLabel>Examples</GroupLabel>
          {examples.map(entry => (
            <Button
              key={entry.path}
              variant="invisible"
              size="small"
              alignContent="start"
              leadingVisual={LightBulbIcon}
              onClick={() => openCopy(entry.path)}
              title={`${entry.name}: opens a copy in this directory`}
              sx={LINE}
              block
            >
              {entry.title ?? entry.name}
            </Button>
          ))}
        </>
      ) : null}
    </Box>
  );
};
