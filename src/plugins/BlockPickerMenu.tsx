/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The menu of blocks a trigger (`/`) opens, as the keyboard and the eye
 * should find it.
 *
 * Lexical's typeahead draws it; this keeps three things about it:
 *
 * - While it is open, its keys are its own. ArrowDown, ArrowUp, Enter, Tab
 *   and Escape are registered at the critical priority, ahead of every
 *   block's own arrow handling (a code block, a collapsible, a layout, a
 *   table, all at a lower or the same priority and registered earlier, would
 *   otherwise take an arrow first and move the caret out of the paragraph).
 * - The highlighted option is drawn as highlighted (a background and an
 *   accent bar from Primer's CSS variables), and the highlight never rests
 *   on a disabled option: the arrows pass over it,
 *   in the direction they were going, so the menu never looks unfocused.
 * - What is typed after the trigger is not seen in the document while the
 *   menu is open: it is drawn transparent (a CSS highlight over its range,
 *   the document unchanged) and shown at the top of the menu instead, as
 *   its filter. Closing the menu without a pick (Escape, a click elsewhere)
 *   shows it again where it was typed; a pick removes it, as before.
 *
 * @module plugins/BlockPickerMenu
 */

import type { JSX, MouseEvent, ReactNode } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import * as ReactDOM from 'react-dom';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  type MenuTextMatch,
  type TriggerFn,
} from '@lexical/react/LexicalTypeaheadMenuPlugin';
import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_CRITICAL,
  type LexicalEditor,
  type TextNode,
} from 'lexical';
import { Text } from '@primer/react';
import { Box } from '@datalayer/primer-addons';

/** The priority of the open menu's keys: ahead of every other handler. */
export const BLOCK_PICKER_COMMAND_PRIORITY = COMMAND_PRIORITY_CRITICAL;

/** The name of the CSS highlight that hides the typed query. */
export const HIDDEN_QUERY_HIGHLIGHT = 'datalayer-docs-typeahead-query';

const HIDDEN_QUERY_STYLE_ID = 'datalayer-docs-typeahead-query-style';

/** An option of the menu: a title, an icon, and whether it can be picked. */
export class BlockPickerOption extends MenuOption {
  title: string;
  icon?: JSX.Element;
  disabled: boolean;

  constructor(
    title: string,
    options: { icon?: JSX.Element; disabled?: boolean } = {},
  ) {
    super(title);
    this.title = title;
    this.icon = options.icon;
    this.disabled = options.disabled ?? false;
  }
}

/**
 * Where the highlight goes when it lands on `index`: there if that option
 * can be picked, else the next one that can, going `step` (wrapping round).
 * `null` when none can.
 */
export function enabledIndex(
  disabled: readonly boolean[],
  index: number,
  step: 1 | -1,
): number | null {
  const count = disabled.length;
  for (let i = 0; i < count; i++) {
    const at = (((index + step * i) % count) + count) % count;
    if (!disabled[at]) {
      return at;
    }
  }
  return null;
}

/** Which way the highlight went from `from` to `to`, in a list of `count`. */
export function stepBetween(
  from: number | null,
  to: number,
  count: number,
): 1 | -1 {
  if (from === null || from === to) {
    return 1;
  }
  // Wrapping from the last to the first is going down; the other way, up.
  if (from === count - 1 && to === 0) {
    return 1;
  }
  if (from === 0 && to === count - 1) {
    return -1;
  }
  return to > from ? 1 : -1;
}

type HighlightRegistry = Map<string, unknown>;
type HighlightConstructor = new (...ranges: Range[]) => unknown;

function highlightApi(): {
  registry: HighlightRegistry;
  Highlight: HighlightConstructor;
} | null {
  const scope = globalThis as unknown as {
    CSS?: { highlights?: HighlightRegistry };
    Highlight?: HighlightConstructor;
  };
  const css = scope.CSS;
  const Highlight = scope.Highlight;
  if (!css?.highlights || !Highlight) {
    return null;
  }
  return { registry: css.highlights, Highlight };
}

function ensureHiddenQueryStyle(document: Document): void {
  if (document.getElementById(HIDDEN_QUERY_STYLE_ID)) {
    return;
  }
  const style = document.createElement('style');
  style.id = HIDDEN_QUERY_STYLE_ID;
  style.textContent = `::highlight(${HIDDEN_QUERY_HIGHLIGHT}) { color: transparent; text-decoration: none; }`;
  document.head.appendChild(style);
}

/**
 * The DOM range of the `length` characters before the caret, when the caret
 * is collapsed in a text node: the trigger and what was typed after it.
 */
export function typedQueryRange(
  editor: LexicalEditor,
  length: number,
): Range | null {
  if (length <= 0) {
    return null;
  }
  return editor.getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
      return null;
    }
    const node = selection.anchor.getNode();
    const end = selection.anchor.offset;
    const start = end - length;
    if (!$isTextNode(node) || start < 0) {
      return null;
    }
    const element = editor.getElementByKey(node.getKey());
    const document = element?.ownerDocument;
    if (!element || !document) {
      return null;
    }
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text | null;
    if (!text || text.data.length < end) {
      return null;
    }
    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, end);
    return range;
  });
}

/** A hidden query: found again with `refresh`, shown again with `dispose`. */
export type HiddenQuery = { refresh: () => void; dispose: () => void };

/**
 * Hide what `length()` says was typed, before the caret, until `dispose`:
 * on every update of the editor, and on `refresh`, the range is found again
 * (the query grows and shrinks as it is typed).
 */
export function hideTypedQuery(
  editor: LexicalEditor,
  length: () => number,
): HiddenQuery {
  const api = highlightApi();
  if (!api) {
    return { refresh: () => undefined, dispose: () => undefined };
  }
  // One page, one highlight of that name: whoever set it last owns it, and
  // only its owner takes it away (a registry may not hand back the very
  // object it was given, so ownership is kept here).
  const token = Symbol('hidden-query');
  let disposed = false;
  const release = () => {
    if (hiddenQueryOwner === token) {
      api.registry.delete(HIDDEN_QUERY_HIGHLIGHT);
      hiddenQueryOwner = null;
    }
  };
  const apply = () => {
    if (disposed) {
      return;
    }
    const range = typedQueryRange(editor, length());
    if (range) {
      ensureHiddenQueryStyle(range.startContainer.ownerDocument as Document);
      api.registry.set(HIDDEN_QUERY_HIGHLIGHT, new api.Highlight(range));
      hiddenQueryOwner = token;
    } else {
      release();
    }
  };
  apply();
  const unregister = editor.registerUpdateListener(apply);
  return {
    refresh: apply,
    dispose: () => {
      disposed = true;
      unregister();
      release();
    },
  };
}

let hiddenQueryOwner: symbol | null = null;

function BlockPickerItem<TOption extends BlockPickerOption>({
  index,
  isSelected,
  onClick,
  onMouseEnter,
  option,
}: {
  index: number;
  isSelected: boolean;
  onClick: () => void;
  onMouseEnter: () => void;
  option: TOption;
}): JSX.Element {
  /*
   * Lexical's `MenuOption` tracks its own element through `setRefElement`.
   * Handed straight to `ref`, the React Compiler's lint takes `option` for a
   * ref object and refuses every read of it during render (`option.title`,
   * `option.disabled`): a callback keeps the registration where a ref
   * callback belongs, and the option an ordinary value.
   */
  const setElement = useCallback(
    (element: HTMLElement | null) => option.setRefElement(element),
    [option],
  );
  return (
    <Box
      as="li"
      tabIndex={-1}
      ref={setElement}
      role="option"
      aria-selected={isSelected && !option.disabled}
      aria-disabled={option.disabled}
      id={'typeahead-item-' + index}
      onMouseEnter={option.disabled ? undefined : onMouseEnter}
      onClick={option.disabled ? undefined : onClick}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        px: 2,
        py: '6px',
        borderRadius: 2,
        cursor: option.disabled ? 'not-allowed' : 'pointer',
        opacity: option.disabled ? 0.5 : 1,
        // Primer's CSS variables, not theme keys: `actionListItem.default.
        // selectedBg` resolves to nothing in the themes the editor runs
        // under, and the highlighted option looked like any other — the menu
        // seemed not to have the keyboard at all.
        bg:
          isSelected && !option.disabled
            ? 'var(--bgColor-accent-muted, rgba(84, 174, 255, 0.4))'
            : 'transparent',
        boxShadow:
          isSelected && !option.disabled
            ? 'inset 2px 0 0 var(--fgColor-accent, #0969da)'
            : 'none',
        color: 'var(--fgColor-default)',
        '&:hover': !option.disabled
          ? {
              bg: 'var(--bgColor-neutral-muted, rgba(129, 139, 152, 0.12))',
            }
          : {},
        listStyle: 'none',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          color: 'var(--fgColor-muted)',
          flexShrink: 0,
        }}
      >
        {option.icon}
      </Box>
      <Text sx={{ fontSize: 1 }}>{option.title}</Text>
    </Box>
  );
}

function BlockPickerList<TOption extends BlockPickerOption>({
  options,
  selectedIndex,
  setHighlightedIndex,
  selectOptionAndCleanUp,
  query,
}: {
  options: TOption[];
  selectedIndex: number | null;
  setHighlightedIndex: (index: number) => void;
  selectOptionAndCleanUp: (option: TOption) => void;
  query: string;
}): JSX.Element {
  // The highlight passes over a disabled option, the way it was going.
  const previous = useRef<number | null>(null);
  useEffect(() => {
    if (selectedIndex === null || selectedIndex >= options.length) {
      previous.current = selectedIndex;
      return;
    }
    if (options[selectedIndex].disabled) {
      const next = enabledIndex(
        options.map(option => option.disabled),
        selectedIndex,
        stepBetween(previous.current, selectedIndex, options.length),
      );
      if (next !== null && next !== selectedIndex) {
        setHighlightedIndex(next);
        options[next].ref?.current?.scrollIntoView?.({ block: 'nearest' });
        return;
      }
    }
    previous.current = selectedIndex;
  }, [options, selectedIndex, setHighlightedIndex]);

  return (
    <Box
      data-block-picker-menu=""
      onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
        // Keep the editor's focus and selection when the scrollbar or the
        // menu's padding is clicked: losing them would close the menu.
        e.preventDefault();
      }}
      sx={{
        // Above whatever the host stacks around the editor. The menu is
        // portaled into Lexical's anchor — absolutely positioned,
        // `z-index: auto` — so a page that keeps its editor on a sheet with
        // a z-index of its own painted the sheet over the menu, and typing
        // `/` showed nothing. The anchor is not a stacking context, so this
        // joins the root one and wins.
        position: 'relative',
        zIndex: 1000,
        bg: 'var(--overlay-bgColor)',
        border: '1px solid',
        borderColor: 'var(--borderColor-default)',
        borderRadius: 2,
        boxShadow:
          'var(--shadow-floating-large, 0 0 0 1px #d1d9e0, 0 40px 80px 0 #25292e3d)',
        p: 1,
        maxHeight: 300,
        overflow: 'auto',
        minWidth: 200,
      }}
    >
      <Box
        data-typeahead-query=""
        aria-label="Filter"
        sx={{
          px: 2,
          py: 1,
          mb: 1,
          fontSize: 1,
          fontFamily: 'mono',
          color: 'var(--fgColor-muted)',
          borderBottom: '1px solid',
          borderColor: 'var(--borderColor-muted)',
        }}
      >
        {query}
      </Box>
      <Box as="ul" role="listbox" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {options.map((option, i) => (
          <BlockPickerItem
            key={option.key}
            index={i}
            isSelected={selectedIndex === i}
            option={option}
            onClick={() => {
              setHighlightedIndex(i);
              selectOptionAndCleanUp(option);
            }}
            onMouseEnter={() => setHighlightedIndex(i)}
          />
        ))}
      </Box>
    </Box>
  );
}

export type BlockPickerMenuProps<TOption extends BlockPickerOption> = {
  options: TOption[];
  /** The trigger: what opens the menu, and what it has matched. */
  triggerFn: TriggerFn;
  onQueryChange: (query: string | null) => void;
  onSelectOption: (
    option: TOption,
    textNodeContainingQuery: TextNode | null,
    closeMenu: () => void,
    matchingString: string,
  ) => void;
  /** The character that opens the menu, shown before the query. */
  trigger?: string;
  /** What a modal or the like the caller draws beside the menu. */
  children?: ReactNode;
};

/** The block menu: Lexical's typeahead, keeping its keys and its query. */
export function BlockPickerMenu<TOption extends BlockPickerOption>({
  options,
  triggerFn,
  onQueryChange,
  onSelectOption,
  trigger: triggerCharacter = '/',
  children,
}: BlockPickerMenuProps<TOption>): JSX.Element {
  const [editor] = useLexicalComposerContext();
  const match = useRef<MenuTextMatch | null>(null);
  const shown = useRef<HiddenQuery | null>(null);

  const trigger = useCallback<TriggerFn>(
    (text, triggerEditor) => {
      const found = triggerFn(text, triggerEditor);
      match.current = found;
      return found;
    },
    [triggerFn],
  );

  // With nothing to offer, no menu is drawn: what was typed is shown then.
  const offered = useRef(options.length);
  useEffect(() => {
    offered.current = options.length;
    shown.current?.refresh();
  }, [options]);

  const onOpen = useCallback(() => {
    shown.current?.dispose();
    shown.current = hideTypedQuery(editor, () =>
      offered.current > 0 ? (match.current?.replaceableString.length ?? 0) : 0,
    );
  }, [editor]);

  const onClose = useCallback(() => {
    shown.current?.dispose();
    shown.current = null;
  }, []);

  useEffect(() => () => shown.current?.dispose(), []);

  return (
    <>
      {children}
      <LexicalTypeaheadMenuPlugin<TOption>
        onQueryChange={onQueryChange}
        onSelectOption={onSelectOption}
        onOpen={onOpen}
        onClose={onClose}
        triggerFn={trigger}
        options={options}
        commandPriority={BLOCK_PICKER_COMMAND_PRIORITY}
        menuRenderFn={(
          anchorElementRef,
          { selectedIndex, selectOptionAndCleanUp, setHighlightedIndex },
          matchingString,
        ) =>
          anchorElementRef.current && options.length
            ? ReactDOM.createPortal(
                <BlockPickerList
                  options={options}
                  selectedIndex={selectedIndex}
                  setHighlightedIndex={setHighlightedIndex}
                  selectOptionAndCleanUp={selectOptionAndCleanUp}
                  query={triggerCharacter + matchingString}
                />,
                anchorElementRef.current,
              )
            : null
        }
      />
    </>
  );
}

export default BlockPickerMenu;
