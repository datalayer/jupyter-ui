/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The shell of `jupyter-react server`: the reactor shell plugin, the notebooks
 * plugin, the Notebooks agent, and the plugins every Reactor host is better
 * with (the plugins manager, the command palette, the theme and the
 * appearance menu), laid out as the Decks, Docs and Cells shells are.
 *
 * Slots: `header` for the shell's view selector and the appearance menu (the
 * theme chooser), `sidebar` for the list of notebooks and the plugins
 * manager, `main` for the open notebook (or, with none open, the hero and the
 * cards), `root` for what positions itself: the agent's chat and the palette.
 */

import { useEffect, useMemo, useRef } from 'react';
import { buildReactorFromPlugins, configurePlugin } from '@datalayer/reactor';
import { ReactorSlot, useReactor } from '@datalayer/reactor/react';
import { Button, Flash } from '@primer/react';
import { HomeIcon } from '@primer/octicons-react';
import { Box } from '@datalayer/primer-addons';
import {
  AppearancePlugin,
  ScrollbarPlugin,
  ThemePlugin,
} from '@datalayer/primer-addons/lib/reactor';
import { ShellPlugin } from '@datalayer/reactor-shell';
import { PluginsManagerPlugin } from '@datalayer/reactor-manager';
import { CommandsPlugin } from '@datalayer/reactor-commands';
import { SpacesPlugin } from '@datalayer/agent-runtimes/lib/agents/plugins/spaces';
import {
  PageAgentPlugin,
  type PageAgentMcpServer,
} from '@datalayer/agent-runtimes/lib/agents/plugins/page-agent/index.js';
import {
  NotebooksPlugin,
  closeNotebook,
  getNotebooksState,
  notebookAddress,
  openNotebook,
  useNotebooksState,
  type JupyterServerConnection,
} from '@datalayer/jupyter-react/plugin';
import { NOTEBOOKS_AGENT } from './agent';
import { BACKEND_URL } from './backend';
import { Band, Eyebrow, NotebooksHero } from './FrontPage';

/** What the server was started with, as `main.tsx` read it from `/config`. */
export type NotebooksHostConfig = {
  /** The Jupyter server the cells run on. */
  jupyter?: JupyterServerConnection;
  /** The inference service the agent reaches its model at. */
  aiInferenceUrl?: string;
  /** The MCP server `jupyter-react server` serves the agent at `/mcp`: the file tools of the served directory. */
  mcpServer?: PageAgentMcpServer;
};

const NOTEBOOKS_ROUTE = '/notebooks/';

/** The notebook the address names, if it names one. */
function addressedNotebook(): string | undefined {
  const path = window.location.pathname;
  if (!path.startsWith(NOTEBOOKS_ROUTE)) {
    return undefined;
  }
  const notebook = path
    .slice(NOTEBOOKS_ROUTE.length)
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent)
    .join('/');
  return notebook.endsWith('.ipynb') ? notebook : undefined;
}

function replacePath(path: string): void {
  if (window.location.pathname !== path) {
    window.history.replaceState(
      window.history.state,
      '',
      path + window.location.search
    );
  }
}

/**
 * The address bar and the open notebook, in step: `/notebooks/<path>` opens
 * that notebook at load and on Back; opening one puts its address in the
 * bar, closing it puts back `/` (the API answers `/notebooks` itself).
 */
function useAddressBar(): void {
  const { open } = useNotebooksState();
  const wrote = useRef(false);
  useEffect(() => {
    const apply = () => {
      const notebook = addressedNotebook();
      if (notebook) {
        void openNotebook(notebook).catch(() => undefined);
      } else if (wrote.current) {
        void closeNotebook().catch(() => undefined);
      }
    };
    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, []);
  useEffect(() => {
    const { space, example } = getNotebooksState();
    if (open && !space && !example) {
      wrote.current = true;
      replacePath(notebookAddress(open));
    } else if (wrote.current) {
      // A notebook of a space, or an example, is no file of this server: no address of its own.
      replacePath('/');
    }
  }, [open]);
}

function createReactor(config: NotebooksHostConfig) {
  return buildReactorFromPlugins([
    // The notebooks are this page: the selector stays out of the header until
    // an extension contributes a second view.
    configurePlugin(ShellPlugin, {
      defaultView: 'notebooks',
      allowNone: false,
    }),
    configurePlugin(NotebooksPlugin, {
      backendUrl: BACKEND_URL,
      jupyter: config.jupyter,
    }),
    // The chat, on the notebooks plugin's tools. The service, in order: what
    // the server was started with, what the app was built with, else core's own.
    configurePlugin(PageAgentPlugin, {
      agent: NOTEBOOKS_AGENT,
      inferenceUrl:
        config.aiInferenceUrl ||
        __JUPYTER_REACT_AI_INFERENCE_URL__ ||
        undefined,
      mcpServer: config.mcpServer,
    }),
    // The reader's Datalayer spaces, under the notebooks: a tree or a list
    // of what each holds, and a notebook of a space opened here — saved back
    // to it — once they sign in (the same session as the agent's).
    SpacesPlugin,
    PluginsManagerPlugin,
    CommandsPlugin,
    ThemePlugin,
    // primer-addons' discreet scrollbar on everything that scrolls; the
    // plugins manager switches it off for the browser's own.
    ScrollbarPlugin,
    // The appearance menu, the theme chooser, at the right of the header.
    AppearancePlugin,
  ]);
}

/** Back to the list, at the right of the header, while a notebook is open. */
function HomeButton() {
  const { open } = useNotebooksState();
  if (!open) {
    return null;
  }
  return (
    <Button
      size="small"
      leadingVisual={HomeIcon}
      onClick={() => void closeNotebook().catch(() => undefined)}
    >
      Home
    </Button>
  );
}

/** The open notebook alone; with none open, the hero above the cards. */
function MainSlot({ config }: { config: NotebooksHostConfig }) {
  const { open } = useNotebooksState();
  if (open) {
    return <ReactorSlot slot="main" />;
  }
  return (
    <>
      <NotebooksHero />
      <Band>
        {config.jupyter ? null : (
          <Flash variant="warning" sx={{ mb: 3 }}>
            This page was not given a Jupyter server: notebooks open, but their
            cells cannot run. Start it with <code>jupyter-react server</code>.
          </Flash>
        )}
        <Eyebrow>Your notebooks</Eyebrow>
        <ReactorSlot slot="main" />
      </Band>
    </>
  );
}

export default function App({ config = {} }: { config?: NotebooksHostConfig }) {
  // Built once: the configuration is what the page was started with.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reactor = useMemo(() => createReactor(config), []);
  useReactor(reactor);
  useAddressBar();
  const { open } = useNotebooksState();
  return (
    <>
      <ReactorSlot slot="root" />
      <Box
        as="header"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          px: 3,
          py: 2,
          borderBottom: '1px solid',
          borderColor: 'border.default',
          bg: 'canvas.subtle',
        }}
      >
        <Box sx={{ fontWeight: 'bold' }}>Jupyter React</Box>
        <Box sx={{ flex: 1 }} />
        <HomeButton />
        <ReactorSlot slot="header" />
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexDirection: ['column', 'column', 'row'],
          alignItems: 'stretch',
          minHeight: ['auto', 'auto', 'calc(100dvh - 49px)'],
        }}
      >
        <Box
          as="aside"
          sx={{
            flex: ['0 0 auto', '0 0 auto', '0 0 280px'],
            minWidth: 0,
            borderRight: ['none', 'none', '1px solid'],
            borderBottom: ['1px solid', '1px solid', 'none'],
            borderColor: 'border.default',
            position: ['static', 'static', 'sticky'],
            top: 0,
            alignSelf: ['stretch', 'stretch', 'flex-start'],
            height: ['auto', 'auto', '100dvh'],
            overflowY: ['visible', 'visible', 'auto'],
            overscrollBehavior: 'contain',
          }}
        >
          <Box sx={{ px: 3, py: 2 }}>
            <ReactorSlot slot="sidebar" />
          </Box>
        </Box>
        <Box
          as="main"
          sx={{
            flex: '1 1 auto',
            minWidth: 0,
            px: open ? 3 : [3, 3, 4],
            py: [3, 3, 4],
          }}
        >
          <MainSlot config={config} />
        </Box>
        {/* Where the agent's chat docks when "Sidebar panel" is picked in its
            header (agent-runtimes' PAGE_AGENT_SIDEBAR_ATTRIBUTE): empty, and
            so of no width, until then; the page makes room for it. */}
        <Box
          as="aside"
          data-page-agent-sidebar=""
          sx={{
            flex: '0 0 auto',
            display: 'flex',
            position: ['static', 'static', 'sticky'],
            top: 0,
            alignSelf: ['stretch', 'stretch', 'flex-start'],
            height: ['auto', 'auto', '100dvh'],
          }}
        />
      </Box>
    </>
  );
}
