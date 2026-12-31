# Changelog

<!-- <START NEW CHANGELOG ENTRY> -->

## 1.0.20

- A state directory: `docs server --state-dir <dir>`, or
  `DATALAYER_DOCS_STATE_DIR` for every command, names where the rooms of open
  documents and the links are kept (`.sync/`). They stay in the folder of
  documents when none is named, as before. With one, a folder of documents
  holds its `.docs` files only. `DocStore(directory, state_directory)` and
  `create_app(state_dir=...)` take it too.

## 1.0.19

- `document_show`: the document drawn in a conversation, on a host of MCP
  Apps (Claude, VS Code, the Datalayer chat). The tool names the page
  `ui://datalayer-docs/view.html` and answers a sentence and a run of blocks;
  the page draws them (paragraphs, headings, lists, code, tables, links, the
  source of an equation and of a Jupyter cell with its text and picture
  outputs) and asks the host for the next run or a fresh one. It is one
  document (`datalayer_docs/view/`, built by `npm run build:view`, 6 kB of
  script, carried by the wheel) with no editor and no framework: it holds no
  token, fetches nothing, and writes every text of the document as text.
  Drawings, videos, embedded decks and spreadsheets are named there, not
  drawn, and their data is not sent. `docs server` serves the page with the
  `documents` toolset. Needs loro-sync 2.5.1 or later.
- `document_set_block_text` is a write, not destructive: only `document_delete_block` removes something, and a host classes a tool by its hints.

## 1.0.18

- The `documents` MCP toolset ships with this package (`datalayer_docs.toolset`,
  entry point `datalayer-docs` in `reactor.mcp.extensions`; it was
  loro-sync's): the `document_` tools join a document's room as a peer, and
  an edit is one small change in the room. `docs server` serves it on its own
  rooms at `/mcp?documents`, with `document_list`, for an agent outside the
  page; the Datalayer MCP server serves the same tools for a document of a
  space. Needs loro-sync 2.5.0 or later.
- Marimo is gone from the package: no picker entry, no
  `INSERT_MARIMO_CELL_COMMAND`, no example. A saved cell whose variant the
  application does not provide is kept as saved, a sentence stands in its
  place, and it does not run.

## 1.0.13

### Added

- **A document is edited together.** A document of `datalayer docs server`
  open in two tabs is one room: each tab sees the other's changes, caret
  and selection, and the header lists who else is there. The server serves
  the rooms (`/sync`), keeps them in the document's `.docs` file, and says
  who you are (`--user-name`, `$DATALAYER_DOCS_USER`, else the OS user).
- **Links.** *Share* in a document's header, and `datalayer docs share`,
  make a link to view a document or to edit it; `docs unshare` and *Remove
  its links* take them away.

### Changed

- **The editor takes one `collaboration` prop**: a `document` room of
  `@datalayer/loro-sync` 1.1, or the options of one to join. The earlier
  fields (`websocketUrl`, `username`, `cursorColor`, `awarenessData`,
  `providerFactory`, `onIdentityResolved`, `onInitialization`) are gone.
  The room's code is loaded on first use.
- **`CommentPlugin` has no `providerFactory`**, and the package no longer
  depends on `yjs`, `y-websocket` and `@lexical/yjs`.

## 1.0.12

### Changed

- **Insert a Design SVG opens wider.** The picker is an extra-large dialog
  with four illustrations per row. `Modal` takes a `width`, and `useModal`'s
  `showModal` passes it.

## 1.0.11

### Added

- **A Design SVG block.** *Design SVG* in the `/` menu and the Insert menu
  opens a searchable picker over the Datalayer design illustrations (those
  of `@datalayer/decks/plugin/design-svg`) and inserts the one picked. The
  document keeps its name; it is drawn in the document's theme, and
  *Change* picks another where the document is editable.
- **A deck block offers the design illustrations.** Inside a Reactor host,
  *Edit slide* lists them under *Datalayer Design SVG* and a slide that
  names one draws it, with the deck's controls shown or hidden.

### Changed

- **The deck block's controls are icons alone, without the thumbnails.**
  Each button keeps its name as its tooltip; the thumbnails column, which
  the document's width cannot spare, is left out.

## 1.0.10

### Fixed

- **The `/` menu has the keyboard while it is open.** Its highlighted
  option was drawn like any other (its background, a Primer theme key,
  resolved to nothing), so after ArrowDown the menu looked unfocused; and
  the first ArrowDown from _Jupyter Cell_ rested on the disabled _Marimo
  Cell_, highlighting nothing at all. The highlighted option now has a
  background and an accent bar, the arrows pass over a disabled option,
  and the menu's ArrowDown, ArrowUp, Enter, Tab and Escape are registered
  at the critical priority, so no block's own arrow handling (a code
  block, a collapsible, a layout, a table) moves the caret instead.
- **What is typed after `/` is no longer seen in the document** while the
  menu is open: it is shown at the top of the menu, as its filter, and
  hidden where it was typed (drawn transparent through a CSS highlight; the
  document itself is unchanged). Escape, or closing the menu without a
  pick, shows it again as it was typed; a pick removes it, as before; with
  nothing matching, no menu is drawn and the text stays visible.

### Changed

- **The deck block's button toggles the deck's own controls** instead of
  opening its specification as JSON. Where the document is editable, the
  tools button above a deck shows `@datalayer/decks`' `DeckView` with every
  control (thumbnails and the slide sorter, notes, export and import,
  present, draw, appearance, the deck's fields, template, slides, layout,
  Edit slide, and its texts edited in place), in the document's theme, and
  hides them again; every change made with them is written to the block.
  Read only, the deck is drawn alone. The JSON dialog, and double-clicking
  a deck to open it, are gone: the deck's own _Deck_ and _Edit slide_
  panels read and change its specification.
- The `/` menu's drawing and keys live in one module
  (`plugins/BlockPickerMenu`), and the spreadsheet and deck blocks keep
  their events from the editor through one hook (`useKeptEvents`).

## 1.0.9

### Added

- **A spreadsheet block**: _Spreadsheet_ in the `/` menu and the toolbar's
  _Insert_ menu (or `INSERT_SPREADSHEET_COMMAND`, with a workbook and a
  height, or nothing for one empty sheet) inserts a workbook drawn and
  edited in place by `@datalayer/cells`: its toolbar, formula bar, grid and
  sheet tabs, in the page's theme and colour mode. The block keeps the
  workbook itself (a `CellsWorkbook`, what a `.cells` file holds), and each
  change made in the grid is written back to it, so the document saves it;
  read-only, the grid shows it and nothing changes. Copied or exported as
  HTML it is a table of its first sheet's values, which pastes back as the
  spreadsheet. `SpreadsheetNode`, `SpreadsheetExtension` (part of
  `JupyterLexicalExtension`) and `SpreadsheetPlugin` are exported.
- The deck block, which inserts a deck from the same menus (_Deck Slide_),
  now takes `@datalayer/decks` ^1.0.46.

## 1.0.8

- The release of 1.0.7 did not publish (a CLI test read a boxed usage error word for word); 1.0.8 is its content.

## 1.0.7

### Changed

- **A document file is `<name>.docs`**: the store of `datalayer docs`
  (`~/.datalayer/docs`) keeps `collection/slug.docs`, `docs new notes.docs`
  and `docs server notes.docs` take a `.docs` file, and the header's
  _Export_ downloads `<id>.docs`. The content is the JSON it was (`title`
  and `content`; an editor state alone reads too). `.json`, `.lexical` and
  `.dlex` are not read any more: the store lists only `.docs` files and a
  command given another name refuses it. `datalayer docs migrate` renames the
  store's earlier files that hold a document (`--dry-run` to see them first;
  it overwrites nothing and can be run again).
- **_Export_ downloads the document's `.docs` file** (JSON, what the store
  keeps) where it downloaded a YAML spec named `.doc.yaml`. _Export this
  section_ is the YAML it was, and _Import_ reads `.docs` files and YAML or
  JSON specs.
- **The header's buttons come from a plugin**: a host installs
  `docsShellPlugins()` (the docs plugin and `DocsToolbarPlugin`) where it
  installed `DocsPlugin`; `DocsPlugin` alone shows a header with no button.

### Added

- **`datalayer.docs.block` (`DocBlocks`)**: a plugin registers its own block
  for the editor's `/` menu and its toolbar's _Insert_: a title, keywords, an
  octicon, the Lexical extensions it needs and what inserting it does. The
  editor takes the same records as its `blocks` prop.
- **`datalayer.docs.action` (`DocActions`)** and `DocsToolbarPlugin`:
  Export, Export this section, the three Import ways and Make a copy are
  Reactor commands (`docs.export`, `docs.exportSection`, `docs.import`,
  `docs.importContent`, `docs.importSection`, `docs.copyExample`: a palette
  or an agent runs them) contributed to the header, which draws what is
  contributed; another plugin adds a button or a menu entry the same way.
- **`DocEditor`** (`@datalayer/docs/lib/embed`): the editor as one component
  for a host that holds the document (an IDE's webview, a desktop app): a
  document in, its changes out, with `parseDocsFile`, `serializeDocsFile`,
  `isDocsFileName` and `DOCS_FILE_EXTENSION` for the file's text.

## 1.0.4

### Added

- `docs server` says when it starts Jupyter for the agent's code sandbox:
  `Starting Jupyter in <folder>…`, an animated character beside it on a
  terminal until Jupyter answers (one plain line in a pipe or CI); Jupyter
  that does not answer within 60 seconds stops the command with the reason.

### Changed

- `docs serve` is renamed `docs server` (`datalayer docs server [DOCUMENT]`,
  same options); `serve` is no longer a command, with no alias. The Makefile
  target is `make server`.

## 1.0.3

- Scrollbars are styled by the page's scrollbar plugin alone
  (`ScrollbarPlugin`, in `docs serve`): the editor and its code blocks no
  longer carry primer-addons' scrollbar styles themselves, so switching the
  plugin off gives the browser's scrollbars back everywhere. A host that
  embeds the editor styles scrollbars itself.
- The agent's chat in `docs serve` chooses how it is shown from its header,
  signed in or not: full-height, floating, draggable, assistant, or docked as
  a sidebar panel beside the page, which makes room for it
  (`@datalayer/agent-runtimes` 1.13.58).
- New document starts from the starter or from an example: Meeting notes,
  Project brief or Research report, copied under the title typed. The
  sidebar and the `docs serve` front page list the examples; `docs.createDoc`
  and its agent tool take an optional `example` id (an unknown one is
  refused), and `docs.new` opens the dialog on one.

## 1.0.2

- `docs serve` gives its agent a code sandbox: a Jupyter kernel in the folder
  it serves from, so the agent can read local files and compute
  (`execute_code`). It needs `datalayer_reactor[sandbox]` 1.5.5.
- Signed in to Datalayer, the page lists your spaces as a tree or a list, and
  opens a document of a space in the editor, saved back to its space.
- The page wears primer-addons' discreet scrollbar on everything that
  scrolls; the plugins manager switches it off.
- Needs `@datalayer/reactor` 1.5.5 and `@datalayer/primer-addons` 1.0.63.
- Needs Python 3.11: the code sandbox does.

## 1.0.1

- A Docs agent in the interface: a chat that lists, reads and writes the
  documents through the page's own commands. It asks for a Datalayer sign-in
  (password or API key) and answers through Datalayer AI inference; the rest of
  the interface needs no account. The plugins manager switches it off and on.
  `DATALAYER_AI_INFERENCE_URL` points it at another inference service.
- A document changed by a command while it is open is read again by its editor,
  which used to save its older content over the change.

## 1.0.0

- The interface (`docs serve`): a front page (the document artwork, then your
  documents as cards, each with a delete button), a Home button, metal dark
  until the reader picks another theme, primer-addons' scrollbar everywhere.
- A document opens (the editor in its Lexical provider), at its top
  (`ScrollToTopPlugin`), spanning the viewport; its cells run on a kernel in
  the browser (Pyodide, the plugin's `browserKernel`); the Marimo cell is
  listed but disabled; the table of contents is a primer-addons Card.
- New documents, from the interface and the CLI, start from the full example
  (formatting, lists, tables, collapsibles, Excalidraw, equations, code,
  Jupyter cells); `docs text` reads one block a line whatever the blocks.
- The Editor's Lexical state tree only with `treeView`.
- Builds: the interface and the container build (Tailwind for this package's
  styles only, one Primer, a UMD module kept off the page's global AMD
  `define`); the lib build has its Jest types; npm installs with
  `legacy-peer-deps`.

## 0.0.1

- First release: `@datalayer/jupyter-lexical` 2.0.22 (with its shared
  scrollbars) moved from jupyter-ui as `@datalayer/docs`, and `jupyter_lexical`
  as `datalayer_docs.jupyter`.
- The Reactor plugin (`@datalayer/docs/lib/plugin`): list, view, new-document
  dialog, commands and agent tools.
- The `datalayer docs` command group (about, new, serve, ls, show, text,
  delete), the documents API under `/documents`, and the Reactor extension.

<!-- <END NEW CHANGELOG ENTRY> -->
