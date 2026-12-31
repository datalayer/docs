/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A deck block, drawn — and, where the document is editable, worked on in
 * place.
 *
 * The deck is `@datalayer/decks`' own renderer in a 16:9 frame; click it,
 * then the arrow keys, space or Page Up/Down move it, Home and End go to
 * its ends. Where the document is editable, a toggle above it shows the
 * deck's own controls — `DeckView` with `BLOCK_DECK_CONTROLS`, every one of
 * `DECK_CONTROLS` but the thumbnails (the block is narrower than a page), each
 * button its icon alone (its word its tooltip): notes, export and import, present, draw,
 * appearance, the deck's fields, template, slides, layout and Edit slide,
 * and its texts edited in place — and hides them again. Every change made
 * with them is written back to the block, so the document saves the deck
 * with everything else. The deck stays on the slide it was on, either way.
 * Read only, the deck is drawn alone.
 *
 * In a Reactor host, the components plugins contribute to the decks'
 * `DeckComponents` point are nameable by the block's slides, as in the
 * decks view: the Datalayer design illustrations when the host lists
 * `@datalayer/decks/plugin/design-svg`, offered under *Datalayer Design SVG*
 * by *Edit slide* and drawn by any slide that names one. Reading the point
 * is what fetches that lazy plugin, so a document with no deck never
 * downloads an illustration. Outside a Reactor host, the block names what
 * its host registered with `registerDeckComponents`.
 *
 * Loaded on demand by `DeckNode`, with the renderer it brings.
 *
 * @module components/DeckComponent
 */

import type { ComponentProps, JSX, Ref } from 'react';
import type { ElementFormatType, NodeKey } from 'lexical';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconButton } from '@primer/react';
import { Box } from '@datalayer/primer-addons';
import { ToolsIcon } from '@primer/octicons-react';
import { BlockWithAlignableContents } from '@lexical/react/LexicalBlockWithAlignableContents';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalEditable } from '@lexical/react/useLexicalEditable';
import { $getNodeByKey } from 'lexical';
import {
  DECK_CONTROLS,
  DeckRenderer,
  DecksHostProvider,
  DeckView,
  useDeckThemeOverride,
  type DeckSpec,
  type DecksTheme,
} from '@datalayer/decks';
import { useContributedDeckComponents } from '@datalayer/decks/plugin';
import { useOptionalReactorPlatform } from '@datalayer/reactor/react';
import {
  useDocThemeStore,
  type DocThemeStore,
} from '../context/DocThemeStoreContext';
import { $isDeckNode } from '../nodes/DeckNode';
import { KEPT_EVENTS, useKeptEvents } from './useKeptEvents';

type DeckComponentProps = Readonly<{
  className: Readonly<{ base: string; focus: string }>;
  format: ElementFormatType | null;
  nodeKey: NodeKey;
  spec: DeckSpec;
}>;

/** The running deck, as the renderer hands it out. */
type DeckApi = ComponentProps<typeof DeckRenderer>['deckRef'] extends
  Ref<infer Api> | undefined
  ? Api
  : never;

/** The keys that move a deck, and where. */
const DECK_KEYS: Record<string, (deck: DeckApi) => void> = {
  ArrowRight: deck => deck.next(),
  ArrowDown: deck => deck.next(),
  PageDown: deck => deck.next(),
  ' ': deck => deck.next(),
  ArrowLeft: deck => deck.prev(),
  ArrowUp: deck => deck.prev(),
  PageUp: deck => deck.prev(),
  Home: deck => deck.slide(0),
  End: deck => deck.slide(deck.getTotalSlides() - 1),
};

/**
 * Steer the deck from the keyboard, once it has been clicked.
 *
 * Reveal's own keys never work here: it ignores the keyboard while an
 * editable element has the focus, and in a document that is the document.
 * So the deck's frame takes the focus when clicked, and its keys are
 * handled — and kept from the editor, which would otherwise move its caret
 * or select the block with them.
 */
function useDeckKeys(deck: { current: DeckApi | null }, drawn: boolean) {
  const frame = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const move = DECK_KEYS[event.key];
      if (!move || !deck.current || event.target !== element) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      move(deck.current);
    };
    element.addEventListener('keydown', onKeyDown);
    return () => element.removeEventListener('keydown', onKeyDown);
  }, [deck, drawn]);
  return frame;
}

/**
 * The deck's controls in a block: all of them but the thumbnails, which take
 * a column the document's width cannot spare.
 */
export const BLOCK_DECK_CONTROLS = DECK_CONTROLS.filter(
  control => control !== 'thumbnails',
);

/**
 * The deck's controls in the document's theme.
 *
 * `DeckView` draws its deck in the theme its host says, primer-addons'
 * page-wide store by default; the document may be drawn from another
 * store (`LexicalPrimerThemeProvider`'s). Told the document's, the deck
 * looks the same with its controls as without. What a deck asks for itself
 * (`useDeckThemeOverride`) still wins, as under the default host.
 */
/** One theme hook per store, so the host stays the same between renders. */
const THEME_HOOKS = new WeakMap<DocThemeStore, () => DecksTheme>();

function deckThemeHookOf(store: DocThemeStore): () => DecksTheme {
  let hook = THEME_HOOKS.get(store);
  if (!hook) {
    hook = function useDocumentDeckTheme(): DecksTheme {
      const { theme, colorMode } = store();
      const asked = useDeckThemeOverride();
      return {
        theme: (asked.variant ?? theme) as DecksTheme['theme'],
        colorMode: (asked.colorMode ?? colorMode) as DecksTheme['colorMode'],
      };
    };
    THEME_HOOKS.set(store, hook);
  }
  return hook;
}

function InDocumentTheme({
  store,
  children,
}: {
  store: DocThemeStore | null;
  children: JSX.Element;
}): JSX.Element {
  if (!store) {
    return children;
  }
  return (
    <DecksHostProvider host={{ useTheme: deckThemeHookOf(store) }}>
      {children}
    </DecksHostProvider>
  );
}

/**
 * The components plugins contributed to the decks' point, folded into the
 * decks' registry while the block is drawn. Rendered only in a Reactor host.
 */
function ContributedDeckComponents(): null {
  useContributedDeckComponents();
  return null;
}

export default function DeckComponent({
  className,
  format,
  nodeKey,
  spec,
}: DeckComponentProps): JSX.Element {
  const [editor] = useLexicalComposerContext();
  const isEditable = useLexicalEditable();
  const themeStore = useDocThemeStore();
  const reactor = useOptionalReactorPlatform();
  const [controlsShown, setControlsShown] = useState(false);
  const working = isEditable && controlsShown;
  // 1-based, as both the renderer and the view count it.
  const [slide, setSlide] = useState(1);
  const deck = useRef<DeckApi | null>(null);
  // The frame is drawn again each time the controls are hidden.
  const keys = useDeckKeys(deck, !working);
  // With its controls shown, the deck's toolbar, panels and texts take
  // their keys, pointer and typing; the editor's caret stays where it is.
  const workingRef = useRef(working);
  useEffect(() => {
    workingRef.current = working;
  }, [working]);
  const keepWhileWorking = useCallback(() => workingRef.current, []);
  const kept = useKeptEvents(KEPT_EVENTS, keepWhileWorking);

  const save = useCallback(
    (next: DeckSpec) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey);
        if ($isDeckNode(node)) {
          node.setSpec(next);
        }
      });
    },
    [editor, nodeKey],
  );

  return (
    <BlockWithAlignableContents
      className={className}
      format={format}
      nodeKey={nodeKey}
    >
      <div
        ref={kept}
        data-lexical-deck-block=""
        style={{ position: 'relative', width: '100%' }}
      >
        {reactor && <ContributedDeckComponents />}
        {isEditable && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
            <IconButton
              icon={ToolsIcon}
              aria-label={
                controlsShown
                  ? "Hide the deck's controls"
                  : "Show the deck's controls"
              }
              aria-pressed={controlsShown}
              data-deck-controls-toggle=""
              size="small"
              variant={controlsShown ? 'primary' : 'invisible'}
              onMouseDown={event => event.preventDefault()}
              onClick={() => setControlsShown(shown => !shown)}
            />
          </Box>
        )}
        {working ? (
          <InDocumentTheme store={themeStore}>
            <DeckView
              spec={spec}
              controls={BLOCK_DECK_CONTROLS}
              onSpecChange={save}
              editText
              wide
              wrapControls
              markControls
              slide={slide}
              onSlideChange={setSlide}
            />
          </InDocumentTheme>
        ) : (
          <div
            ref={keys}
            tabIndex={-1}
            style={{ position: 'relative', width: '100%', outline: 'none' }}
          >
            {/*
              `chrome` is the room the page keeps around a deck: the frame is
              never taller than the window less that, so a deck in a narrow
              window still fits on screen whole.
            */}
            <DeckRenderer
              spec={spec}
              chrome={160}
              deckRef={deck}
              slide={slide}
              onSlideChange={setSlide}
            />
          </div>
        )}
      </div>
    </BlockWithAlignableContents>
  );
}
