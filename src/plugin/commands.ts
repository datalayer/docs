/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/** The ids of the plugin's screen commands, for a host that binds or lists them itself. */
export const DOCS_COMMANDS = {
  list: 'docs.list',
  create: 'docs.new',
  open: 'docs.open',
  remove: 'docs.delete',
} as const;

/**
 * The plugin's data as commands: what an agent reads and writes documents
 * with. Each takes an argument and answers with a value; the Python half
 * (`datalayer_docs/commands.py`) registers the same ids against its store.
 */
export const DOCS_DATA_COMMANDS = {
  listDocs: 'docs.listDocs',
  getDoc: 'docs.getDoc',
  createDoc: 'docs.createDoc',
  updateDoc: 'docs.updateDoc',
  deleteDoc: 'docs.deleteDoc',
} as const;
