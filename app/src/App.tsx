/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Docs shell: the reactor shell plugin, the docs plugin, and the plugins
 * every Reactor host is better with — the manager, the palette, the theme and
 * the appearance menu — and the Datalayer design illustrations, for the
 * slides of a document's deck blocks.
 *
 * The Docs agent is one of the plugins, as in the Decks and Cells shells: a
 * chat that works on the documents through their own commands, once the person
 * signs in to Datalayer. The plugins manager, in the sidebar, switches it and
 * every other plugin off and on. Signed in, the spaces plugin lists their
 * spaces in the sidebar, and a document of one opens here, in its room on
 * Datalayer (`DATALAYER_DOC_ROOMS`): edited with whoever else has it open,
 * there or in the Datalayer editor, and kept by the room, never as a copy
 * saved back. The agent lists and opens them too, through the spaces
 * plugin's tools.
 *
 * Three slots: `header` for the shell's view selector and the appearance
 * menu, `sidebar` for the list of documents, `main` for the open one. `root`
 * is rendered once, for the palette and the "new document" dialog.
 *
 * The address and the open document are kept in step: `/documents/<id>`
 * opens that document (once the server's list has it), and opening one puts
 * its address in the bar. What follows the `?` stays: a link's token
 * (`?share=`) and the name a tab goes by (`?as=`).
 *
 * A document is a room: two tabs on it see each other's changes, carets
 * and selections, and its header lists who else is there.
 *
 * Signed in to Datalayer, the header offers "Split view" while a document
 * is open: the document beside itself, on a second connection to its room
 * (`SecondPane`), so one person sees what two collaborators see of each
 * other. The room is the server's for a document it keeps, the space's for
 * a document of a space. Off, nothing of it is mounted.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { buildReactorFromPlugins, configurePlugin } from '@datalayer/reactor';
import { ReactorSlot, useReactor } from '@datalayer/reactor/react';
import { Button } from '@primer/react';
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
import { DecksDesignSvgPlugin } from '@datalayer/decks/plugin/design-svg';
import {
  SpacesPlugin,
  datalayerSpaces,
} from '@datalayer/agent-runtimes/lib/agents/plugins/spaces';
import {
  PageAgentPlugin,
  type PageAgentMcpServer,
  type PageAgentSandbox,
} from '@datalayer/agent-runtimes/lib/agents/plugins/page-agent/index.js';
import type { DocsCollaboration } from '../../src/collaboration';
import { SplitView, SplitViewToggle } from '../../src/collaboration/SplitView';
import {
  isSplitView,
  splitViewOffer,
} from '../../src/collaboration/splitViewState';
import {
  docsShellPlugins,
  closeDoc,
  docById,
  docId,
  isRoomDoc,
  openDoc,
  useDocEntries,
  useDocsState,
  useOpenDoc,
} from '../../src/plugin';
import { DOCS_AGENT } from './agent';
import { DATALAYER_DOC_ROOMS } from './datalayerRooms';
import { FrontPage } from './FrontPage';
import { SecondPane } from './SecondPane';

const BACKEND_URL: string = __DOCS_BACKEND_URL__ || window.location.origin;
const DOCS_ROUTE = '/documents';

/** Whether somebody is signed in to Datalayer: the session of the spaces and of the agent. */
const signedInNow = (): boolean => datalayerSpaces.session().signedIn;

/** The document id the address names, if any. */
const addressedDoc = (): string | undefined => {
  const path = window.location.pathname.replace(/\/+$/, '');
  return path.startsWith(`${DOCS_ROUTE}/`)
    ? path.slice(DOCS_ROUTE.length + 1)
    : undefined;
};

function useAddressBar(): void {
  const entries = useDocEntries();
  const open = useOpenDoc();
  const resolved = useRef(false);
  useEffect(() => {
    const wanted = addressedDoc();
    if (!resolved.current && wanted && docById(wanted)) {
      resolved.current = true;
      openDoc(wanted);
    }
  }, [entries]);
  useEffect(() => {
    // `/` rather than `/documents` when nothing is open: that address is the API's.
    const next = open ? `${DOCS_ROUTE}/${docId(open)}` : '/';
    if (open || resolved.current) {
      if (window.location.pathname !== next) {
        window.history.replaceState(
          window.history.state,
          '',
          `${next}${window.location.search}`,
        );
      }
      resolved.current = true;
    }
  }, [open]);
}

/** What the server was started with, as `main.tsx` read it from `/config`. */
export type DocsHostConfig = {
  /** The inference service the agent reaches the model at; core's own when unsaid. */
  aiInferenceUrl?: string;
  /** The code sandbox `docs server` runs for the agent: a Jupyter kernel in the folder it started in. */
  sandbox?: PageAgentSandbox;
  /** The MCP server `docs server` serves the agent at `/mcp`: the file tools of its folder. */
  mcpServer?: PageAgentMcpServer;
  /** The rooms `docs server` serves: a document open in two tabs is edited together. */
  collaboration?: DocsCollaboration;
};

const createReactor = (config: DocsHostConfig) =>
  buildReactorFromPlugins([
    configurePlugin(ShellPlugin, { defaultView: 'docs', allowNone: false }),
    // The cells run on a kernel in the browser (Pyodide): no server to start.
    ...docsShellPlugins({
      backendUrl: BACKEND_URL,
      browserKernel: true,
      collaboration: config.collaboration,
      // The documents of the reader's Datalayer spaces, each in its room.
      spaces: DATALAYER_DOC_ROOMS,
    }),
    // The Datalayer design illustrations as components a deck block's
    // slides may name, offered by its Edit slide panel: fetched when a deck
    // block first reads the decks' components point.
    DecksDesignSvgPlugin,
    configurePlugin(PageAgentPlugin, {
      agent: DOCS_AGENT,
      inferenceUrl: config.aiInferenceUrl,
      sandbox: config.sandbox,
      mcpServer: config.mcpServer,
    }),
    // The reader's Datalayer spaces, under the list of documents: a tree or
    // a list of what each holds, and a document of a space opened here, in
    // its room, once they sign in (the same session as the agent's).
    SpacesPlugin,
    PluginsManagerPlugin,
    CommandsPlugin,
    ThemePlugin,
    // primer-addons' discreet scrollbar on everything that scrolls; the
    // plugins manager switches it off for the browser's own.
    ScrollbarPlugin,
    AppearancePlugin,
  ]);

/** Back to the front page, while a document is open (as Decks and Cells). */
function HomeButton() {
  const open = useOpenDoc();
  if (!open) {
    return null;
  }
  return (
    <Button size="small" leadingVisual={HomeIcon} onClick={() => closeDoc()}>
      Home
    </Button>
  );
}

/** The open document, or the front page while none is. */
function MainSlot() {
  const open = useOpenDoc();
  return open ? <ReactorSlot slot="main" /> : <FrontPage />;
}

export default function App({ config = {} }: { config?: DocsHostConfig }) {
  // Built once: the configuration is what the page was started with.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reactor = useMemo(() => createReactor(config), []);
  useReactor(reactor);
  useAddressBar();
  // The split view: asked for with the header's toggle, and offered to who
  // is signed in to Datalayer (the session of the agent and the spaces)
  // while the open document is in a room: the server's, or its space's.
  const [splitWanted, setSplitWanted] = useState(false);
  const signedIn = useSyncExternalStore(
    datalayerSpaces.subscribe,
    signedInNow,
  );
  const open = useOpenDoc();
  // Read again when the page's rooms are configured: `isRoomDoc` reads them.
  useDocsState();
  const offer = splitViewOffer({
    signedIn,
    open: Boolean(open),
    room: open ? isRoomDoc(open) : false,
  });
  const split = isSplitView(splitWanted, offer);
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
        <Box sx={{ fontWeight: 'bold' }}>Datalayer Docs</Box>
        <Box sx={{ flex: 1 }} />
        <SplitViewToggle
          offer={offer}
          checked={split}
          onChange={setSplitWanted}
          unavailable="This document is in no room: a document the server keeps, or one of your Datalayer spaces, is edited with others."
        />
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
            // Beside the page, the sidebar stays in view and scrolls on its own.
            position: ['static', 'static', 'sticky'],
            top: 0,
            alignSelf: ['stretch', 'stretch', 'flex-start'],
            height: ['auto', 'auto', '100dvh'],
            overflowY: ['visible', 'visible', 'auto'],
            overscrollBehavior: 'contain',
            px: 3,
            py: 2,
          }}
        >
          <ReactorSlot slot="sidebar" />
        </Box>
        <Box
          as="main"
          sx={{ flex: '1 1 auto', minWidth: 0, px: [3, 3, 4], py: [3, 3, 4] }}
        >
          <SplitView
            split={split}
            // The viewport, less the header and the page's margins.
            height="calc(100dvh - 113px)"
            second={() =>
              open ? (
                <SecondPane
                  id={docId(open)}
                  editorKey={`${docId(open)}@${open.revision ?? 0}`}
                />
              ) : null
            }
          >
            <MainSlot />
          </SplitView>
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
