/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Sharing the open document, as a plugin: a *Share* button in its header,
 * made of Reactor commands and entries of `DocActions` like every other
 * button there.
 *
 * - *Copy a view link*: whoever opens it reads the document as it changes;
 * - *Copy an edit link*: whoever opens it changes it too;
 * - *Remove its links*: every link made to the document opens nothing.
 *
 * The entries are in the header of a document that is a room, for a reader
 * whose host makes links (`DocsCollaboration.links`). What a link is worth
 * is the host's to say: `datalayer docs server` has no accounts, and says
 * so in its documentation.
 *
 * @module plugin/share
 */

import { contribution, definePlugin } from '@datalayer/reactor';
import type { DocLinkAccess } from '../collaboration/localServer';
import { DocActions, type DocActionResult } from './points';
import {
  docById,
  getDocsState,
  isBackendRoomDoc,
  type DocEntry,
} from './store';

/** The name of the plugin of the open document's Share button. */
export const DOCS_SHARE_PLUGIN_NAME = '@datalayer/docs/share';

export const DOCS_SHARE_COMMANDS = {
  viewLink: 'docs.shareViewLink',
  updateLink: 'docs.shareUpdateLink',
  removeLinks: 'docs.removeLinks',
} as const;

const canShare = (entry: DocEntry | undefined): boolean =>
  !!entry && isBackendRoomDoc(entry) && !!getDocsState().collaboration?.links;

const opened = (): { id: string; entry: DocEntry } => {
  const id = getDocsState().selected;
  const entry = id ? docById(id) : undefined;
  if (!id || !entry) {
    throw new Error('No document is open.');
  }
  return { id, entry };
};

const openCanShare = (): boolean => {
  const id = getDocsState().selected;
  return canShare(id ? docById(id) : undefined);
};

const copyLink = async (access: DocLinkAccess): Promise<DocActionResult> => {
  const { id, entry } = opened();
  const links = getDocsState().collaboration?.links;
  if (!links || !canShare(entry)) {
    throw new Error('This document has no link to make.');
  }
  const { url } = await links.create(id, access);
  const what = access === 'view' ? 'view' : 'change';
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // No clipboard here (a page that is not focused, an old browser): said.
    return { ok: true, message: `A link to ${what} this document: ${url}` };
  }
  return {
    ok: true,
    message: `A link to ${what} this document is on the clipboard. It works where this server answers.`,
  };
};

export const DocsSharePlugin = definePlugin({
  name: DOCS_SHARE_PLUGIN_NAME,
  version: '1.0.12',
  displayName: 'Docs sharing',
  description:
    'The Share button of the open document: links to view it or to change it.',
  octicon: 'link',
  commands: [
    {
      id: DOCS_SHARE_COMMANDS.viewLink,
      name: 'Copy a view link',
      description: 'Whoever opens it reads the document as it changes',
      octicon: 'link',
      category: 'Docs',
      isEnabled: openCanShare,
      execute: () => copyLink('view'),
    },
    {
      id: DOCS_SHARE_COMMANDS.updateLink,
      name: 'Copy an edit link',
      description: 'Whoever opens it changes the document too',
      octicon: 'link',
      category: 'Docs',
      isEnabled: openCanShare,
      execute: () => copyLink('update'),
    },
    {
      id: DOCS_SHARE_COMMANDS.removeLinks,
      name: 'Remove its links',
      description: 'Every link made to the document opens nothing from now on',
      octicon: 'trash',
      category: 'Docs',
      isEnabled: openCanShare,
      execute: async (): Promise<DocActionResult> => {
        const { id } = opened();
        const links = getDocsState().collaboration?.links;
        if (!links) {
          throw new Error('This document has no link to remove.');
        }
        const count = await links.revokeAll(id);
        return {
          ok: true,
          message:
            count === 0
              ? 'This document had no link.'
              : `${count} link${count === 1 ? '' : 's'} removed: whoever came through ${count === 1 ? 'it' : 'them'} is out.`,
        };
      },
    },
  ],
  contributes: [
    contribution(
      DocActions,
      {
        command: DOCS_SHARE_COMMANDS.viewLink,
        menu: 'Share',
        label: 'Share',
        shown: doc => canShare(doc.entry),
      },
      { id: 'share-view-link', order: 40 },
    ),
    contribution(
      DocActions,
      {
        command: DOCS_SHARE_COMMANDS.updateLink,
        menu: 'Share',
        shown: doc => canShare(doc.entry),
      },
      { id: 'share-update-link', order: 41 },
    ),
    contribution(
      DocActions,
      {
        command: DOCS_SHARE_COMMANDS.removeLinks,
        menu: 'Share',
        shown: doc => canShare(doc.entry),
      },
      { id: 'share-remove-links', order: 42 },
    ),
  ],
});

export default DocsSharePlugin;
