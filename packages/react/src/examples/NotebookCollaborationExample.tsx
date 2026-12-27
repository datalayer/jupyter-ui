/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { useEffect, useMemo, useState } from 'react';
import { Heading, Label, Text } from '@primer/react';
import { EyeIcon, PeopleIcon } from '@primer/octicons-react';
import { Box } from '@datalayer/primer-addons';
import type { INotebookContent } from '@jupyterlab/nbformat';
import type { ServerConnection, ServiceManager } from '@jupyterlab/services';
import { ExampleJupyterReactTheme } from './ExampleJupyterReactTheme';
import {
  CollaborationStatus,
  createCollaborationProvider,
  useJupyter,
  type CollaborationBackend,
  type ICollaborationProvider,
  type LoroCollaborationUser,
} from '../jupyter';
import { Notebook, NotebookToolbar } from '../components';
import nbformatExample from './notebooks/NotebookExample1.ipynb.json';

/** The two people of the example: each notebook joins the room as one of them. */
const PEOPLE: LoroCollaborationUser[] = [
  { id: 'ada', name: 'Ada Lovelace', color: '#8250df' },
  { id: 'grace', name: 'Grace Hopper', color: '#bf3989' },
];

export type INotebookCollaborationExampleProps = {
  /** What the server keeps the notebook's shared document in. */
  backend: CollaborationBackend;
  title: string;
  /** What the server needs for this backend. */
  requirement: string;
  /** The notebook file both sides open: created from the example when missing. */
  path: string;
};

/**
 * Create the notebook the room is of when the server does not have it.
 */
async function ensureNotebook(
  serviceManager: ServiceManager.IManager,
  path: string,
  content: INotebookContent
): Promise<void> {
  await serviceManager.ready;
  try {
    await serviceManager.contents.get(path, { content: false });
    return;
  } catch (error) {
    if ((error as ServerConnection.ResponseError)?.response?.status !== 404) {
      throw error;
    }
  }
  await serviceManager.contents.save(path, {
    type: 'notebook',
    format: 'json',
    content,
  });
}

/** What a provider says of its connection, kept as React state. */
function useProviderState(provider: ICollaborationProvider | undefined) {
  const [status, setStatus] = useState(
    provider?.status ?? CollaborationStatus.Disconnected
  );
  const [readOnly, setReadOnly] = useState(provider?.readOnly ?? false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!provider) {
      return;
    }
    setStatus(provider.status);
    setReadOnly(provider.readOnly);
    const onStatus = (_: unknown, next: CollaborationStatus) => {
      setStatus(next);
      if (next === CollaborationStatus.Connected) {
        setError(null);
      }
    };
    const onReadOnly = (_: unknown, next: boolean) => setReadOnly(next);
    const onError = (_: unknown, reason: Error) => setError(reason.message);
    const { statusChanged, readOnlyChanged, errorOccurred } = provider.events;
    statusChanged.connect(onStatus);
    readOnlyChanged.connect(onReadOnly);
    errorOccurred.connect(onError);
    return () => {
      statusChanged.disconnect(onStatus);
      readOnlyChanged.disconnect(onReadOnly);
      errorOccurred.disconnect(onError);
    };
  }, [provider]);
  return { status, readOnly, error };
}

type ISideProps = {
  id: string;
  name: string;
  provider: ICollaborationProvider;
  serviceManager: ServiceManager.IManager;
  startDefaultKernel: boolean;
};

function Side(props: ISideProps) {
  const { id, name, provider, serviceManager, startDefaultKernel } = props;
  const { status, readOnly, error } = useProviderState(provider);
  return (
    <Box
      sx={{
        flex: 1,
        minWidth: 0,
        border: '1px solid',
        borderColor: 'border.default',
        borderRadius: 2,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          p: 2,
          bg: 'canvas.subtle',
          borderBottom: '1px solid',
          borderColor: 'border.default',
        }}
      >
        <PeopleIcon />
        <Text sx={{ fontWeight: 'bold' }}>{name}</Text>
        <Label
          variant={
            status === CollaborationStatus.Connected
              ? 'success'
              : status === CollaborationStatus.Error
                ? 'danger'
                : 'attention'
          }
        >
          {status}
        </Label>
        {readOnly && (
          <Label variant="secondary">
            <EyeIcon size={12} /> Can view
          </Label>
        )}
      </Box>
      {error && (
        <Box sx={{ p: 2, bg: 'danger.subtle' }} role="alert">
          {error}
        </Box>
      )}
      <Notebook
        id={id}
        height="calc(100vh - 300px)"
        serviceManager={serviceManager}
        startDefaultKernel={startDefaultKernel}
        collaborationProvider={provider}
        Toolbar={NotebookToolbar}
      />
    </Box>
  );
}

/**
 * Two notebooks on the same room, side by side: what one types, runs or
 * moves shows in the other, with its caret and its avatar.
 */
export function NotebookCollaborationExample(
  props: INotebookCollaborationExampleProps
) {
  const { backend, title, requirement, path } = props;
  const { serviceManager } = useJupyter();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!serviceManager) {
      return;
    }
    let cancelled = false;
    setReady(false);
    setError(null);
    ensureNotebook(serviceManager, path, nbformatExample as INotebookContent)
      .then(() => {
        if (!cancelled) {
          setReady(true);
        }
      })
      .catch(reason => {
        if (!cancelled) {
          setError(String(reason));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [path, serviceManager]);

  // One provider per notebook: each is a connection of its own to the room.
  const providers = useMemo(
    () =>
      ready
        ? PEOPLE.map(user =>
            backend === 'yjs'
              ? createCollaborationProvider({ backend, path })
              : createCollaborationProvider({ backend, path, user })
          )
        : null,
    [backend, path, ready]
  );
  useEffect(() => {
    return () => {
      providers?.forEach(provider => provider.dispose());
    };
  }, [providers]);

  return (
    <ExampleJupyterReactTheme>
      <Box p={3}>
        <Heading as="h2" sx={{ mb: 1 }}>
          {title}
        </Heading>
        <Text as="p" sx={{ mb: 3, color: 'fg.muted' }}>
          {requirement}
        </Text>
        {error && (
          <Box sx={{ mb: 3, p: 2, bg: 'danger.subtle' }} role="alert">
            The notebook {path} could not be prepared: {error}
          </Box>
        )}
        {!error && (!serviceManager || !providers) && (
          <Box sx={{ mb: 3, p: 2, bg: 'attention.subtle' }}>
            Preparing the notebook {path}…
          </Box>
        )}
        {serviceManager && providers && (
          <Box sx={{ display: 'flex', gap: 2, flexDirection: 'row' }}>
            {providers.map((provider, index) => (
              <Side
                key={PEOPLE[index].id}
                id={`${path}-${PEOPLE[index].id}`}
                name={
                  backend === 'yjs'
                    ? `Collaborator ${index + 1}`
                    : PEOPLE[index].name
                }
                provider={provider}
                serviceManager={serviceManager}
                // One kernel for the example: the first side starts it.
                startDefaultKernel={index === 0}
              />
            ))}
          </Box>
        )}
      </Box>
    </ExampleJupyterReactTheme>
  );
}

export default NotebookCollaborationExample;
