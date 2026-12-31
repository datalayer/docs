/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The open document, in the main slot: the package's `Editor`, started from
 * the document's editor state, saving every change back through the store
 * (to the backend when the plugin was given one), a moment after typing stops.
 *
 * A document that is a room (the plugin was given a collaboration, and the
 * backend keeps the document) is edited with whoever else has it open: its
 * door is asked once when it opens, the editor is bound to the room, and
 * the room's server keeps it: nothing is saved from here. So is a document
 * of a space in its room on the space's service (the plugin was given the
 * spaces' rooms): a door that refuses, or a room that cannot be joined, is
 * said in place of the editor, and the document is not edited as a copy
 * behind the room's back. Somebody who may only view it reads it: the
 * editor takes no input, and its header says "View only".
 *
 * An example opened as itself is read-only: its editor is not editable, it
 * saves nothing, and its header offers to make a copy of it instead.
 *
 * The header has no button of its own: it draws what plugins contribute to
 * `DocActions`, each entry naming a Reactor command. `DocsToolbarPlugin`
 * brings Export (the document as its `.docs` file, or the section the cursor
 * is in), Import (replacing the document or adding to its end: see `spec`) and
 * Make a copy. The blocks plugins contribute to `DocBlocks` are handed to
 * the editor, for its insert menus.
 *
 * The editor is loaded on first use: importing the plugin does not pull the
 * whole editor — Lexical, the Jupyter stack, Excalidraw — into a host that
 * never opens a document.
 *
 * @module plugin/DocsView
 */

import type { ChangeEvent, JSX } from 'react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { type AnyLexicalExtensionArgument } from 'lexical';
import { Button, Flash, Label, Spinner, Text } from '@primer/react';
import {
  DownloadIcon,
  LinkIcon,
  RepoForkedIcon,
  TrashIcon,
  UploadIcon,
  type Icon,
} from '@primer/octicons-react';
import {
  Box,
  SplitButton,
  type SplitButtonOption,
} from '@datalayer/primer-addons';
import type { RegisteredCommand } from '@datalayer/reactor';
import { useContributions, useReactorPlatform } from '@datalayer/reactor/react';
import { LexicalProvider } from '../context/LexicalContext';
import type { DocBlock } from '../context/DocBlocksContext';
import {
  ReadOnlyExtension,
  createDocTracker,
  createSaveExtension,
} from '../editor/hostExtensions';
import { setOpenDocEditor } from './openEditor';
import { useDocRoom, useDocRoomSource } from './useDocRoom';
import {
  DocActions,
  DocBlocks,
  type DocAction,
  type DocActionResult,
  type DocActionTarget,
} from './points';
import {
  docId,
  isExampleDoc,
  isRoomDoc,
  isSpaceRoomDoc,
  mirrorDoc,
  replaceDoc,
  useDocsState,
  useOpenDoc,
} from './store';

export {
  ReadOnlyExtension,
  SAVE_DELAY_MS,
  createDocTracker,
  createSaveExtension,
} from '../editor/hostExtensions';

const Editor = lazy(() => import('../editor/Editor'));

/** The octicons a header command may name, by name. */
const HEADER_ICONS: Record<string, Icon> = {
  download: DownloadIcon,
  upload: UploadIcon,
  'repo-forked': RepoForkedIcon,
  link: LinkIcon,
  trash: TrashIcon,
};

/** A header entry with the command it names, as the header draws it. */
export type DocHeaderEntry = {
  id: string;
  action: DocAction;
  command: RegisteredCommand;
  label: string;
  enabled: boolean;
};

/** What the header draws, in order: a button of its own, or a split button of entries. */
export type DocHeaderItem =
  | { kind: 'button'; entry: DocHeaderEntry }
  | { kind: 'menu'; menu: string; entries: DocHeaderEntry[] };

/** Whether a command can run now: a predicate that throws says it cannot. */
const enabledNow = (command: RegisteredCommand): boolean => {
  if (!command.isEnabled) {
    return true;
  }
  try {
    return command.isEnabled();
  } catch {
    return false;
  }
};

/**
 * The header of a document, from what is contributed to `DocActions`: the
 * entries shown for it, each with its command, those of one `menu` gathered
 * where the first of them stands. An entry naming a command nobody
 * registered is left out: its plugin is off.
 */
export const docHeaderItems = (
  contributed: ReadonlyArray<{ id: string; value: DocAction }>,
  commandOf: (id: string) => RegisteredCommand | undefined,
  target: DocActionTarget,
): DocHeaderItem[] => {
  const items: DocHeaderItem[] = [];
  for (const each of contributed) {
    const command = commandOf(each.value.command);
    if (!command || each.value.shown?.(target) === false) {
      continue;
    }
    const entry: DocHeaderEntry = {
      id: each.id,
      action: each.value,
      command,
      label: each.value.label ?? command.name,
      enabled: enabledNow(command),
    };
    const menu = each.value.menu;
    if (menu === undefined) {
      items.push({ kind: 'button', entry });
      continue;
    }
    const known = items.find(
      item => item.kind === 'menu' && item.menu === menu,
    );
    if (known && known.kind === 'menu') {
      known.entries.push(entry);
    } else {
      items.push({ kind: 'menu', menu, entries: [entry] });
    }
  }
  return items;
};

/**
 * The blocks plugins add to the insert menus. The list is kept while its
 * blocks are the same: an editor is rebuilt when it changes. Every editor of
 * a document is built with them, so that each knows the nodes of the others.
 */
export const useDocBlocks = (): readonly DocBlock[] => {
  const contributedBlocks = useContributions(DocBlocks);
  const held = useRef<readonly DocBlock[]>([]);
  const nextBlocks = contributedBlocks.map(each => each.value);
  if (
    nextBlocks.length !== held.current.length ||
    nextBlocks.some((block, index) => block !== held.current[index])
  ) {
    held.current = nextBlocks;
  }
  return held.current;
};

export const DocsView = (): JSX.Element | null => {
  const open = useOpenDoc();
  const { browserKernel } = useDocsState();
  const id = open ? docId(open) : undefined;
  const revision = open?.revision ?? 0;
  const platform = useReactorPlatform();
  const actions = useContributions(DocActions);
  const blocks = useDocBlocks();
  const example = open ? isExampleDoc(open) : false;
  // A room: edited with others, and kept by the room's server.
  const shared = open ? isRoomDoc(open) : false;
  // A room of a space: it takes no whole file, a command replaces the
  // document through this editor.
  const spaceRoom = open ? isSpaceRoomDoc(open) : false;
  const tracker = useMemo(() => createDocTracker(), [id, revision]);
  // The state the editor starts from is read once per document: a save
  // rewrites the catalog's copy, and the editor must not be rebuilt for it.
  // Replaced by a command (an agent's), the document is read again: an editor
  // still on the old state would save it over the change.
  const initial = useRef<{
    key?: string;
    state?: string;
    blocks?: readonly DocBlock[];
  }>({});
  const key = id ? `${id}@${revision}` : undefined;
  if (open && initial.current.key !== key) {
    initial.current = { key, state: JSON.stringify(open.content), blocks };
  } else if (open && initial.current.blocks !== blocks) {
    // A plugin's blocks came or went, and the editor is rebuilt for them:
    // from what it holds now, not from what the document opened with.
    initial.current = {
      key,
      state: JSON.stringify(tracker.content() ?? open.content),
      blocks,
    };
  }
  // The room of the open document, from its door: asked once per document
  // opened, never on a render.
  const roomSource = useDocRoomSource(
    shared ? open : undefined,
    key,
    undefined,
    true,
  );
  const roomNow = useDocRoom(roomSource.source, id, key, roomSource.room ?? id);
  const roomError = roomSource.error ?? roomNow?.error;
  const extensions = useMemo<AnyLexicalExtensionArgument[]>(
    () =>
      !id
        ? []
        : example
          ? [ReadOnlyExtension, tracker.extension]
          : shared
            ? [
                tracker.extension,
                // The room keeps the document: the catalog's copy follows.
                createSaveExtension(content => mirrorDoc(id, content)),
              ]
            : [
                tracker.extension,
                createSaveExtension(content => {
                  void replaceDoc(id, { content }, { revision }).catch(error =>
                    console.error(`[docs] ${id} was not saved`, error),
                  );
                }),
              ],
    [id, revision, example, shared, tracker],
  );
  // The editor on screen, for the header's commands: its state is ahead of
  // the catalog's while a save waits.
  useEffect(
    () =>
      id
        ? setOpenDocEditor({
            id,
            content: tracker.content,
            block: tracker.block,
            ...(spaceRoom ? { replace: tracker.replace } : {}),
          })
        : undefined,
    [id, tracker, spaceRoom],
  );
  // A rebuilt editor drops the save that was waiting: what it held is saved.
  const saved = useRef(blocks);
  useEffect(() => {
    if (saved.current === blocks) {
      return;
    }
    saved.current = blocks;
    const content = tracker.content();
    if (id && !example && !shared && content) {
      void replaceDoc(id, { content }, { revision }).catch(error =>
        console.error(`[docs] ${id} was not saved`, error),
      );
    }
  }, [blocks, id, example, shared, revision, tracker]);
  const [said, setSaid] = useState<{ error: boolean; text: string }>();
  // What went wrong belongs to the document it went wrong on.
  useEffect(() => setSaid(undefined), [id]);
  const file = useRef<HTMLInputElement>(null);
  const picking = useRef<DocHeaderEntry | undefined>(undefined);
  if (!open || !id) {
    return null;
  }
  const items = docHeaderItems(actions, name => platform.getCommand(name), {
    id,
    entry: open,
    example,
  });
  const execute = (entry: DocHeaderEntry, argument?: unknown): void => {
    platform
      .executeCommand<unknown, DocActionResult | undefined>(
        entry.command.id,
        argument,
      )
      .then(result =>
        setSaid(
          result?.message === undefined
            ? undefined
            : { error: false, text: result.message },
        ),
      )
      .catch((error: unknown) =>
        setSaid({
          error: true,
          text: error instanceof Error ? error.message : String(error),
        }),
      );
  };
  const run = (entry: DocHeaderEntry): void => {
    if (!entry.action.file) {
      execute(entry);
      return;
    }
    // The header asks for the file, and hands it to the command.
    picking.current = entry;
    if (file.current) {
      file.current.accept = entry.action.file.accept;
      file.current.setAttribute('aria-label', entry.action.file.label);
      file.current.click();
    }
  };
  const onFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    const entry = picking.current;
    if (!chosen || !entry) {
      return;
    }
    void chosen
      .text()
      .then(text => execute(entry, { file: { name: chosen.name, text } }));
  };
  const iconOf = (command: RegisteredCommand): Icon | undefined =>
    typeof command.octicon === 'string'
      ? HEADER_ICONS[command.octicon]
      : undefined;
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        // The page spans the viewport, less the title, the toolbar and the
        // shell around it, and a margin at the bottom.
        '& .editor-scroller': { minHeight: 'calc(100dvh - 260px)' },
      }}
    >
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}
      >
        <Text as="h2" sx={{ fontSize: 3, fontWeight: 'bold', m: 0, flex: 1 }}>
          {open.title}
        </Text>
        {example && <Label variant="accent">Example, read-only</Label>}
        {items.map(item => {
          if (item.kind === 'button') {
            const { entry } = item;
            return (
              <Button
                key={entry.id}
                size="small"
                variant={entry.action.primary ? 'primary' : 'default'}
                leadingVisual={iconOf(entry.command)}
                disabled={!entry.enabled}
                data-command={entry.command.id}
                onClick={() => run(entry)}
              >
                {entry.label}
              </Button>
            );
          }
          const options: SplitButtonOption[] = item.entries.map(
            (entry, index) => ({
              value: entry.id,
              label: entry.label,
              icon: iconOf(entry.command),
              description: entry.command.description,
              disabled: !entry.enabled,
              ...(index > 0 ? { action: true } : {}),
            }),
          );
          const pick = (value: string): void => {
            const chosen = item.entries.find(entry => entry.id === value);
            if (chosen) {
              run(chosen);
            }
          };
          return (
            <SplitButton
              key={`menu:${item.menu}`}
              size="small"
              aria-label={item.menu}
              menuLabel={`${item.menu} options`}
              options={options}
              disabled={!item.entries[0].enabled}
              onRun={pick}
              onSelect={pick}
            />
          );
        })}
        <input
          ref={file}
          type="file"
          hidden
          aria-label="File to import"
          onChange={onFile}
        />
      </Box>
      {example && (
        <Text sx={{ color: 'fg.muted', fontSize: 1 }}>
          An example, to read: Make a copy to edit it as your own document.
        </Text>
      )}
      {said && (
        <Flash variant={said.error ? 'danger' : 'success'}>{said.text}</Flash>
      )}
      {/* The editor's own skeleton waits inside it, for a collaborative room. */}
      {/* The editor reports itself to the Lexical context (useLexical). */}
      <LexicalProvider key={key}>
        <Suspense fallback={<Spinner size="medium" />}>
          {!shared ? (
            <Editor
              id={id}
              initialEditorState={initial.current.state}
              extensions={extensions}
              blocks={blocks}
              lite={browserKernel}
            />
          ) : roomError ? (
            // Refused at the door: said, and not edited alone behind the room's back.
            <Flash variant="danger">{roomError}</Flash>
          ) : roomNow?.options ? (
            <Editor
              id={id}
              collaboration={roomNow.options}
              extensions={extensions}
              blocks={blocks}
              lite={browserKernel}
            />
          ) : (
            <Spinner size="medium" />
          )}
        </Suspense>
      </LexicalProvider>
    </Box>
  );
};

export default DocsView;
