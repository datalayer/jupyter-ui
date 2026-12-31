/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The entry of `jupyter-react server`'s interface: the host's configuration
 * first (where the kernels are, where the agent's model is), then the shell.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import * as Reactor from '@datalayer/reactor';
import { setReactorSharedModules } from '@datalayer/reactor';
import * as ReactorReact from '@datalayer/reactor/react';
import { ThemedProvider, useThemeStore } from '@datalayer/primer-addons';
import { readPageAgentMcpServer } from '@datalayer/agent-runtimes/lib/agents/plugins/page-agent/index.js';
import App, { type NotebooksHostConfig } from './App';
import { BACKEND_URL } from './backend';
import './styles.css';

/** One React for the page, for an extension that would bring its own. */
setReactorSharedModules({
  react: React,
  '@datalayer/reactor': Reactor,
  '@datalayer/reactor/react': ReactorReact,
});

/** What the host was started with. A page served by anything else gets none, and says so. */
async function hostConfig(): Promise<NotebooksHostConfig> {
  let body: {
    jupyter?: { url?: unknown; token?: unknown } | null;
    ai_inference_url?: unknown;
    mcp_server?: unknown;
  };
  try {
    const response = await fetch(`${BACKEND_URL}/config`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return {};
    }
    body = (await response.json()) as typeof body;
  } catch {
    return {};
  }
  const { url, token } = body.jupyter ?? {};
  return {
    jupyter:
      typeof url === 'string' && typeof token === 'string'
        ? { url, token }
        : undefined,
    aiInferenceUrl:
      typeof body.ai_inference_url === 'string'
        ? body.ai_inference_url
        : undefined,
    // The agent's MCP server, which `jupyter-react server` serves at /mcp:
    // the file tools of the served directory. A description this page
    // cannot read fails here, said, rather than leaving the agent without it.
    mcpServer: readPageAgentMcpServer(body.mcp_server),
  };
}

/** Metal, dark, until the reader picks another theme: applied once, then the choice is theirs (as Decks, Docs and Cells). */
const DEFAULT_THEME_APPLIED = 'datalayer-jupyter-react-default-theme';

function applyDefaultTheme(): void {
  if (window.localStorage.getItem(DEFAULT_THEME_APPLIED) === 'metal-dark') {
    return;
  }
  const store = useThemeStore.getState();
  store.setTheme('metal', false);
  store.setColorMode('dark');
  window.localStorage.setItem(DEFAULT_THEME_APPLIED, 'metal-dark');
}

applyDefaultTheme();
void hostConfig().then(config =>
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ThemedProvider useStore={useThemeStore}>
        <App config={config} />
      </ThemedProvider>
    </React.StrictMode>
  )
);
