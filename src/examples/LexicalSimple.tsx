/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

import { useEffect, useState, useMemo, useCallback } from 'react';
import { Button, Heading, Text, ToggleSwitch } from '@primer/react';
import { Box, collaboratorColor } from '@datalayer/primer-addons';
import {
  useLexical,
  Editor,
  LexicalProvider,
  LexicalPrimerThemeProvider,
  nbformatToLexical,
} from '..';
import { useExampleThemeStore } from './themeStore';

import LEXICAL_MODEL from './content/Example.lexical.json';
import NBFORMAT_MODEL from './content/Example.ipynb.json';

const INITIAL_LEXICAL_STATE = JSON.stringify(LEXICAL_MODEL);

const LexicalEditor = ({ hasRuntime }: { hasRuntime: boolean }) => {
  const { editor } = useLexical();
  // Which palette a collaborator's colour comes out of.
  const { theme: themeVariant, colorMode } = useExampleThemeStore();
  const urlParams = new URLSearchParams(window.location.search);
  const isCollaborative =
    urlParams.get('collab') === 'true' || urlParams.get('collabRoom') !== null;
  const collabRoom =
    urlParams.get('collabRoom') || 'jupyter-lexical-collaboration-room';
  const collabPane = urlParams.get('collabPane') || '1';
  // The Loro server `make start` brings up beside the examples: it serves
  // every room and asks for no token. A server that asks for one takes it
  // from `?collabToken=`.
  const collabWs = urlParams.get('collabWs') || 'ws://localhost:3002';
  const collabToken = urlParams.get('collabToken') || undefined;

  const collaboration = useMemo(() => {
    if (!isCollaborative) {
      return undefined;
    }
    const name = collabPane === '2' ? 'Collaborator 2' : 'Collaborator 1';
    // Their colour is the theme's, picked by who they are, so both panes
    // agree without either being told (see `CollaboratorPalette`).
    const color = collaboratorColor(name, themeVariant, colorMode);
    return {
      url: collabWs,
      id: collabRoom,
      token: collabToken,
      user: { id: `pane-${collabPane}`, name, color },
    };
  }, [
    collabPane,
    collabRoom,
    collabWs,
    collabToken,
    isCollaborative,
    themeVariant,
    colorMode,
  ]);

  // Who this pane is, for the parent window: the LexicalCollaborative
  // example writes it above the pane.
  const paneName = collaboration?.user.name;
  const paneColor = collaboration?.user.color;
  useEffect(() => {
    if (paneName && window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'lexical-collaborator-identity',
          pane: collabPane,
          name: paneName,
          color: paneColor,
        },
        window.location.origin,
      );
    }
  }, [collabPane, paneName, paneColor]);

  const handleSessionConnection = useCallback(() => {
    // Intentionally no-op: avoid noisy session logs on reconnection/state updates.
  }, []);

  return (
    <Box sx={{ mx: 'auto', maxWidth: 1100, px: 3 }}>
      <Box>
        <Editor
          treeView
          id={collaboration?.id}
          collaboration={collaboration}
          // A room is seeded by its server: this is the document edited alone.
          initialEditorState={INITIAL_LEXICAL_STATE}
          runtimeEnabled={hasRuntime}
          onSessionConnection={handleSessionConnection}
        />
        <Button
          onClick={(e: React.MouseEvent) => {
            e.preventDefault();
            if (editor) {
              nbformatToLexical(NBFORMAT_MODEL as any, editor);
            }
          }}
        >
          Insert Notebook Model
        </Button>
      </Box>
    </Box>
  );
};

const AppToolbar = (props: {
  hasRuntime: boolean;
  toggleRuntime: (v: boolean) => void;
}) => {
  const { hasRuntime, toggleRuntime } = props;

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'flex-start',
        width: '100%',
      }}
    >
      <Box sx={{ flex: 1, textAlign: 'left' }}>
        <Heading as="h2" sx={{ mb: 1 }}>
          Lexical Simple
        </Heading>
        <Text as="p" sx={{ m: 0, color: 'var(--fgColor-muted)' }}>
          Current lexical example.
        </Text>
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          marginLeft: 'auto',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Text
            id="runtime-toggle-label"
            sx={{ fontSize: 0, color: 'var(--fgColor-muted)' }}
          >
            Runtime
          </Text>
          <ToggleSwitch
            size="small"
            defaultChecked={hasRuntime}
            onChange={(on: boolean) => toggleRuntime(on)}
            statusLabelPosition="end"
            aria-labelledby="runtime-toggle-label"
          />
        </Box>
      </Box>
    </Box>
  );
};

export const LexicalSimple = () => {
  const getInitialRuntimeState = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const isCollabMode =
      urlParams.get('collab') === 'true' ||
      urlParams.get('collabRoom') !== null;
    const runtimeParam = urlParams.get('runtime');
    if (runtimeParam !== null) {
      return runtimeParam === 'true';
    }
    if (isCollabMode) {
      return false;
    }
    const stored = localStorage.getItem('hasRuntime');
    return stored !== 'false';
  };

  const [hasRuntime] = useState(getInitialRuntimeState);
  // Shared, persisted examples theme store (same pattern as jupyter-react
  // examples): the selector updates the store, and the provider below passes
  // the selected theme + colormode down so the example updates accordingly.
  const themeStore = useExampleThemeStore;

  const toggleRuntime = (newValue: boolean) => {
    localStorage.setItem('hasRuntime', String(newValue));
    const url = new URL(window.location.href);
    url.searchParams.set('runtime', String(newValue));
    window.location.href = url.toString();
  };

  return (
    <LexicalPrimerThemeProvider useStore={themeStore}>
      <AppToolbar hasRuntime={hasRuntime} toggleRuntime={toggleRuntime} />
      <LexicalProvider>
        <LexicalEditor hasRuntime={hasRuntime} />
      </LexicalProvider>
    </LexicalPrimerThemeProvider>
  );
};

export default LexicalSimple;
