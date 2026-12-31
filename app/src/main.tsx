/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import * as Reactor from '@datalayer/reactor';
import { setReactorSharedModules } from '@datalayer/reactor';
import * as ReactorReact from '@datalayer/reactor/react';
import { ThemedProvider, useThemeStore } from '@datalayer/primer-addons';
import '../../style/index.css';
import {
  readPageAgentMcpServer,
  readPageAgentSandbox,
} from '@datalayer/agent-runtimes/lib/agents/plugins/page-agent/index.js';
import { localDocsCollaboration } from '../../src/collaboration';
import App, { type DocsHostConfig } from './App';

/**
 * What an extension installed beside the server may borrow from this shell:
 * publishing our React keeps a module fetched at runtime from bringing a
 * second one whose hooks throw.
 */
setReactorSharedModules({
  react: React,
  '@datalayer/reactor': Reactor,
  '@datalayer/reactor/react': ReactorReact,
});

/**
 * The Docs shell opens in the metal theme, dark, until the reader picks
 * another in it: applied once, then the stored choice is theirs (as Decks).
 */
const DEFAULT_THEME_APPLIED = 'datalayer-docs-default-theme';

function applyDefaultTheme() {
  if (window.localStorage.getItem(DEFAULT_THEME_APPLIED) === 'metal-dark') {
    return;
  }
  const store = useThemeStore.getState();
  store.setTheme('metal', false);
  store.setColorMode('dark');
  window.localStorage.setItem(DEFAULT_THEME_APPLIED, 'metal-dark');
}

const BACKEND_URL: string = __DOCS_BACKEND_URL__ || window.location.origin;

/**
 * Where the inference service is, as the server was started: asked before the
 * first render, because the reactor is built once. A server with no answer
 * (a static preview) means the default, not a broken page.
 */
async function hostConfig(): Promise<DocsHostConfig> {
  let body: {
    ai_inference_url?: unknown;
    sandbox?: unknown;
    mcp_server?: unknown;
    sync_url?: unknown;
  };
  try {
    const response = await fetch(`${BACKEND_URL}/config`, {
      headers: { Accept: 'application/json' },
      // The page waits for this answer: not for one that never comes.
      signal: AbortSignal.timeout(3000),
    });
    body = (await response.json()) as typeof body;
  } catch {
    return {};
  }
  return {
    ...(typeof body.ai_inference_url === 'string'
      ? { aiInferenceUrl: body.ai_inference_url }
      : {}),
    // The agent's code sandbox, which `docs server` runs: a description this
    // page cannot read fails here, said, rather than leaving the agent without it.
    sandbox: readPageAgentSandbox(body.sandbox),
    // The agent's MCP server, which `docs server` serves at /mcp: the file
    // tools of its folder. A description this page cannot read fails here.
    mcpServer: readPageAgentMcpServer(body.mcp_server),
    // The rooms the server keeps, who the reader is in them and its links:
    // asked once, here. A server that says it has rooms and then does not
    // answer for them fails here, said.
    ...(typeof body.sync_url === 'string'
      ? {
          collaboration: await localDocsCollaboration(
            BACKEND_URL,
            body.sync_url,
          ),
        }
      : {}),
  };
}

applyDefaultTheme();

void hostConfig()
  .then(config =>
    createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <ThemedProvider useStore={useThemeStore}>
          <App config={config} />
        </ThemedProvider>
      </React.StrictMode>,
    ),
  )
  .catch((error: unknown) => {
    // What the server was started with could not be read: said on the page.
    document.getElementById('root')!.textContent =
      `Datalayer Docs could not start: ${error instanceof Error ? error.message : String(error)}`;
    throw error;
  });
