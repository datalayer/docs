[![Datalayer](https://images.datalayer.io/legacy/datalayer-25.svg)](https://datalayer.ai)

[![Become a Sponsor](https://img.shields.io/static/v1?label=Become%20a%20Sponsor&message=%E2%9D%A4&logo=GitHub&style=flat&color=1ABC9C)](https://github.com/sponsors/datalayer)

# ☰ 📄 Datalayer Docs

![The Datalayer Docs editor: a heading, a paragraph, a list and an equation are typed, then a Jupyter cell is inserted from the slash menu, run, and its chart stays in the document](https://images.datalayer.io/products/documents/documents-editor.gif)

_Text, lists and equations as you type them, and a Jupyter cell that runs in the document and keeps its chart there._

> Rich documents with live Jupyter cells, for accessible and reproducible data analysis.

Datalayer Docs is a document editor built on [Lexical](https://lexical.dev):
headings, lists, tables, equations, diagrams, images, video — and Jupyter
cells that run code on a kernel and keep their outputs in the text. It was
`@datalayer/jupyter-lexical` (and `jupyter_lexical` on PyPI) in the
[jupyter-ui](https://github.com/datalayer/jupyter-ui) repository; it lives
here now, beside [Cells](https://github.com/datalayer/cells) and
[Decks](https://github.com/datalayer/decks), with the same two halves:

| Package           | Registry | What it is                                                                                           |
| ----------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `@datalayer/docs` | npm      | The editor, its extensions and plug-ins, the conversions, the agent tools, and the Reactor plugin    |
| `datalayer_docs`  | PyPI     | The `datalayer docs` command, the documents API, the Reactor extension, the Jupyter server extension |

## Install

```bash
npm install @datalayer/docs
pip install datalayer_docs            # the command, the API and the Reactor extension
pip install 'datalayer_docs[jupyter]' # ... and the Jupyter server extension
```

Moving from `@datalayer/jupyter-lexical`: replace the dependency and the
import specifier; the exports are the same (`Editor`,
`JupyterLexicalExtension`, the nodes, the plug-ins, the tools…), and deep
imports keep their paths (`@datalayer/docs/lib/...`, `@datalayer/docs/style/...`).

## The command

Installed beside the Datalayer CLI, `datalayer_docs` adds a `docs` group to
the `datalayer` command (the `datalayer.cli` entry point); on its own the
`docs` script runs the same group.

```bash
datalayer docs about                # what Docs is, and its version
datalayer docs new notes.docs       # the starter document, as a file
datalayer docs new research/notes   # ... or in the store (~/.datalayer/docs, or $DATALAYER_DOCS_DIR)
datalayer docs ls                   # the documents of the store
datalayer docs show research/notes  # one document, as JSON
datalayer docs text research/notes  # its plain text
datalayer docs server [notes.docs]  # the API and the interface, one origin (:8798)
datalayer docs delete research/notes
datalayer docs migrate [--dry-run]  # rename the store's earlier files to .docs
```

A document is a `.docs` file, in the store (`collection/slug.docs`, or
`slug.docs`) and anywhere else: JSON, the document's `title` beside its
`content`, the Lexical editor state (a `.docs` file holding the editor state
alone, `{"root": …}`, reads as a document too). No other name is read: a
`.json`, `.lexical` or `.dlex` file, as documents were named before, is
refused. `datalayer docs migrate` renames those of the store that hold a
document (`--docs-dir` for another directory, `--dry-run` first to see
them); it touches no content, overwrites nothing and can be run again.

`docs server` hosts a Reactor platform with the docs plugin: the documents API
under `/documents` and, when it has been built (`make build-app`, or a wheel
that carries it), the interface at `/`.

`docs server` also gives its agent a code sandbox: a Jupyter kernel on your
machine, started before the server listens and stopped with it, whose working
directory is the folder you ran the command in. The agent's spec declares it
(`sandboxVariant: 'jupyter-server'`) and the server says where it is in
`GET /config`; the agent then has the `execute_code` tool, so it reads the
files of that folder (notes, CSV, a draft) and computes there what it puts in
a document. The kernel runs code as you, so the sandbox is served on a loopback
interface only (`--host 127.0.0.1`, the default; another interface is refused)
and answers this server's own page only. It needs `jupyter_server`,
`ipykernel` and `code_sandboxes`, which the package brings
(`datalayer_reactor[sandbox]`); when they are missing, `server` stops and says
what to install.

While Jupyter starts, the terminal says so: `Starting Jupyter in <folder>…`,
an animated character running beside it, cleared once Jupyter answers (in a
pipe, a log or CI the line is printed once, plain). A Jupyter server that does
not answer within 60 seconds stops the command with the reason.

`docs server` also serves its agent an **MCP server**, at `/mcp` of the same
address: a [reactor MCP server](https://github.com/datalayer/reactor/tree/main/apps/mcp-server)
whose tools work on the files of the folder you ran the command in, the same
folder as the code sandbox. The agent has three of them: `list_files` (a
folder's files and folders), `read_file` (a UTF-8 text file, up to 1 MB) and
`write_file` (creates a file, with its folders, or replaces it whole). A new
file is written at once; replacing a file that already exists asks you first,
in the chat (*Replace notes.md, a file that already exists*), and nothing is
written until you approve — decline, and the agent is told so. There is
no delete. Every path is read from that folder, and one that leads out of it —
`..`, an absolute path elsewhere, a symbolic link pointing away — is refused
with the reason. Documents are not files of the folder: the agent makes and
changes them with its `docs_` tools, and uses the file tools for your
other files. The terminal prints where the MCP server is and its tools
(`The agent's MCP server: http://127.0.0.1:<port>/mcp (tools: …)`), and the
page reads it from `GET /config` (`mcp_server`). The tools write as you, so,
as the sandbox, the MCP server answers this machine's own page only: a
request from another site, or to a name that is not a loopback one, is
refused.

The chat's footer has a **model menu**: the models Datalayer AI inference
routes (Claude on Bedrock, Qwen on Alibaba), opening on the agent's own. The
model picked answers the next message, on your account's credits.

## The Reactor plugin

`@datalayer/docs/lib/plugin` puts documents in any Reactor shell: a list in
the sidebar slot with a _New document_ button, the open document in the main
slot (the package's `Editor`, saving each change back), a "Docs" view in the
shell's selector, and commands — `docs.list`, `docs.new`, `docs.open`,
`docs.delete` and the data commands `docs.listDocs`, `docs.getDoc`,
`docs.createDoc`, `docs.updateDoc`, `docs.deleteDoc` — declared to agents as
one `AgentTools` bundle (`src/plugin/agentTools.json`).

_New document_ asks for a title, an optional family, and what to start from:
the starter, a tour of what a document holds, or one of the examples —
_Meeting notes_, _Project brief_, _Research report_ — copied with the title
you typed in its title heading. The examples are listed under the documents
too: choosing one there opens it as itself, read-only (the editor is not
editable, every write to it is refused, an agent's too), with _Make a copy_
to start a document from it; on the `docs server` front page, choosing one
opens _New document_ on it. An agent does the same with `docs.createDoc`'s `example` (the example's
id, as `DOC_EXAMPLES` lists it); an id that is not an example is refused. The
examples live in `src/plugin/exampleDocuments.json`, which the Python half
reads too (`datalayer_docs/example_documents.json`, kept equal by a test).

The open document's header has two split buttons. _Export_ downloads the
document's file (`<id>.docs`: its `title` and its `content`, the Lexical
editor state, as the store keeps it); its menu's _Export this section_
downloads, as a YAML spec (`kind: section`), the section the cursor is in
(or last clicked, on an example): from the nearest heading to the next of
the same level or above, or the top-level block alone when no heading comes
before it. _Import_ uploads a `.docs` file, or a YAML or JSON spec
(`kind: document`), and replaces the whole document with it; its menu's _Add its content_ appends a document export's
blocks, and _Add a section_ appends a section export. A file of the other
kind, or not a spec, is refused with a sentence saying why, before anything
changes. Import is off on an example.

```tsx
import { buildReactorFromPlugins } from '@datalayer/reactor';
import { docsShellPlugins } from '@datalayer/docs/lib/plugin';

const reactor = buildReactorFromPlugins([
  ...docsShellPlugins({ backendUrl: 'http://localhost:8798' }),
]);
```

`docsShellPlugins()` is the docs plugin and the plugin of the open
document's header. `DocsPlugin` alone shows a document under a header with
no button: the header draws what is contributed to it.

### For plugin authors

The docs plugin opens three contribution points. Each takes typed records
from any Reactor plugin, and gives them back while that plugin is on.

**`datalayer.docs.block` (`DocBlocks`): a block of your own in the insert
menus.** The editor's `/` menu and its toolbar's _Insert_ offer the blocks
contributed here, after the editor's own. A block is a record:

| Field | |
| --- | --- |
| `id` | its identity among the blocks (`acme.callout`); two of one id are refused |
| `title` | what the menus read |
| `keywords` | more words the `/` menu finds it by |
| `icon` | an octicon, beside its title |
| `extensions` | the Lexical extensions it needs in the editor: the one registering its node and its command. The editor is built with them |
| `insert(editor)` | insert it at the selection: dispatch its command, or update the editor |

```tsx
import { contribution, definePlugin } from '@datalayer/reactor';
import { DocBlocks } from '@datalayer/docs/lib/plugin';
import { NoteIcon } from '@primer/octicons-react';
import { CalloutExtension, INSERT_CALLOUT_COMMAND } from './callout';

export const CalloutPlugin = definePlugin({
  name: '@acme/callout',
  contributes: [
    contribution(
      DocBlocks,
      {
        id: 'acme.callout',
        title: 'Callout',
        keywords: ['note', 'aside'],
        icon: NoteIcon,
        extensions: [CalloutExtension], // defineExtension({ nodes: [CalloutNode], register: … })
        insert: editor => editor.dispatchCommand(INSERT_CALLOUT_COMMAND, undefined),
      },
      { id: 'callout' },
    ),
  ],
});
```

A document holding a block needs the block's plugin to be read again: with
the plugin off, the editor has no node of that type. The editor is rebuilt
when the blocks change (from what it holds, which is saved first).

**`datalayer.docs.action` (`DocActions`): a button of your own in the open
document's header.** An entry names a Reactor command by id; the command
gives it its name, its description (in a menu), its octicon (`download`,
`upload` or `repo-forked`) and whether it can run now (`isEnabled`: an entry
that cannot is drawn disabled, never hidden). The command acts on the open
document (`getDocsState().selected`), so a palette or an agent runs it too.
`DocsToolbarPlugin` contributes Export (orders 20, 21), Import (30 to 32)
and Make a copy (10) this way.

| Field | |
| --- | --- |
| `command` | the id of the Reactor command to run |
| `menu` | the split button it is in, by its name (`Export`): the first entry in `order` is what the button runs, the others are its menu; without one, a button of its own |
| `label` | what the entry reads, in place of the command's name |
| `primary` | a button of its own in the accent colour |
| `file` | `{ accept, label }`: the header asks for a file first, and hands the command `{ file: { name, text } }` |
| `shown` | `(doc) => boolean`, with `{ id, entry, example }`: whether the entry is in this document's header |

What the command answers is said under the header when it carries a
`message` (`{ ok: true, message }`); what it throws is said there as an error.

```tsx
definePlugin({
  name: '@acme/review',
  commands: [
    {
      id: 'acme.review.exportPdf',
      name: 'Export as PDF',
      description: 'The document, paginated',
      octicon: 'download',
      execute: () => print(docById(getDocsState().selected!)!),
    },
  ],
  contributes: [
    contribution(DocActions, { command: 'acme.review.exportPdf', menu: 'Export' }, { id: 'pdf', order: 25 }),
  ],
});
```

**`datalayer.docs.catalog` (`DocCatalog`)**: documents a plugin hands in,
listed while the plugin is on.

### The editor alone, in another host

`DocEditor` (`@datalayer/docs/lib/embed`) is the editor as one component,
for a host that holds the document itself: an IDE's webview, a desktop app.
A document in, every change out; no router, no sign-in, no server and no
Reactor platform are assumed.

```tsx
import { DocEditor, parseDocsFile, serializeDocsFile } from '@datalayer/docs/lib/embed';
import '@datalayer/docs/style/index.css';

const { title, content } = parseDocsFile(text);          // the .docs file's text in

<DocEditor
  content={content}
  documentKey={uri}                                       // a new key reads `content` again
  onChange={next => host.changed(serializeDocsFile({ title, content: next }))}
  blocks={blocks}                                         // the host's own insertable blocks
/>;
```

| Prop | |
| --- | --- |
| `content` | the document: a Lexical editor state, or the text of a `.docs` file. Read at mount and when `documentKey` changes |
| `documentKey` | which document this is; change it to show another, or the same one read again |
| `onChange(content)` | every change of the content, `changeDelay` ms (800) after typing stops |
| `readOnly` | show it, change nothing |
| `blocks` | `DocBlock`s for the insert menus (what `DocBlocks` takes) |
| `extensions` | more Lexical extensions, or the bundled ones configured |
| `id`, `serviceManager` | for the agent's block tools and a Jupyter server's kernels |
| `runtimeEnabled`, `lite` | run the code cells (off by default), on a kernel in the browser with `lite` |
| `height`, `fallback` | the scrolling area's height; what is shown while the editor loads |

`DocumentEmbed`, of the same entry, is the framed, save-nothing embed of a
documentation page.

The plugin opens the documents of the reader's Datalayer spaces: it
contributes an opener for `document` artifacts to the reactor's
`ArtifactOpeners` (see
the [Datalayer Spaces plugin](https://datalayer.ai/agentspecs/ui/spaces) of `@datalayer/agent-runtimes`).
`docs server` mounts the spaces plugin in its sidebar: once signed in to
Datalayer, browse your spaces as a tree or a list and open a document; it is
listed under the space's name, each change is written back to the space, and
deleting it takes it off the list only.

On the Python side, installing `datalayer_docs` beside a Reactor host
publishes the `docs` extension (the `datalayer.reactor.extensions` entry
point): the `/documents` routes, the same data commands against the store,
the agent tools bundle, and the plugin's Module Federation container when it
has been built into `share/` (`make build-extension`).

## The Jupyter server extension

```bash
pip install 'datalayer_docs[jupyter]'
jupyter server extension enable datalayer_docs.jupyter
make build-jupyter   # the page, into datalayer_docs/jupyter/static
jupyter server       # then open /datalayer_docs
```

## Development

```bash
make install         # pip install -e ".[test]"
npm install          # or, in the Datalayer workspace, `npm i` at its root
make build-lib       # lib/
make test            # jest and pytest
make examples        # the editor's examples on :3211
make dev-app         # the interface on :5192, against `datalayer docs server` on :8798
```

See [RELEASE.md](RELEASE.md) for releases.

## Extensions

The editor is built with [Lexical extensions](https://lexical.dev/docs/extensions/intro):
every behaviour of this package is an extension in `src/extensions`, and
`JupyterLexicalExtension` bundles them all. A host depends on the bundle from
its own root extension, adds what is its own — namespace, theme, initial
state, focus on mount — and renders the content editable where it wants it:

```tsx
import { AutoFocusExtension } from '@lexical/extension';
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { JupyterLexicalExtension, commentTheme } from '@datalayer/docs';
import { defineExtension } from 'lexical';

// Module scope: the composer rebuilds the editor whenever this reference changes.
const extension = defineExtension({
  name: 'my-app/Document',
  namespace: 'my-document',
  theme: commentTheme,
  dependencies: [JupyterLexicalExtension, AutoFocusExtension],
});

export const Document = () => (
  <LexicalExtensionComposer extension={extension} contentEditable={null}>
    <ContentEditable className="editor-input" />
  </LexicalExtensionComposer>
);
```

Bundled behaviours are reconfigured from the root with `configExtension`, for
instance `configExtension(HistoryExtension, { disabled: true })` for a
collaborative document, or `configExtension(ListMaxIndentLevelExtension, { maxDepth: 3 })`.
Some of them expose signals in their output so a live editor can be
reconfigured without being rebuilt — the list ceiling, or the `lexicalId` and
`serviceManager` of `LexicalStateExtension` that register the editor in the
shared store for agent tools.

Two kinds of behaviour need the host: what only the host has (a kernel,
completion providers) and what hangs off the host's DOM (floating menus).
The first are output components — `JupyterInputOutputExtension`,
`ComponentPickerMenuExtension` and `InlineCompletionExtension` — placed with
`useExtensionComponent` or `<ExtensionComponent lexical:extension={…} />`;
the second stay React plug-ins rendered as children of the composer, as do
the toolbar, the comments panel and the collaboration provider.

Every extension keeps a React plug-in of the same name in `src/plugins` for an
editor still built with `LexicalComposer`; the plug-in is a thin wrapper over
the extension's `register…` function, so both paths share one implementation.

## Video, Loom and deck blocks

Three block types come with the bundle, and with `/` in the editor:

- **Video** (`VideoExtension`, `VideoNode`): records the screen or the camera
  with the browser's own `MediaRecorder` — no account, no key, no upload. The
  file stays in the page's memory: **it is lost when the page reloads**, and
  nobody else editing the document sees it. Download keeps a copy. After a
  reload the block says its video is gone rather than pretending it never was.
- **Loom Video** (`LoomExtension`, `LoomNode`): an empty block that records a
  [Loom](https://www.loom.com) video — the author signs in to their Loom
  account, where the video is saved — or takes the address of one, and then
  shows it. Pasting a Loom address offers to embed it.
- **Deck Slide** (`DeckExtension`, `DeckNode`): a deck drawn by
  `@datalayer/decks` from its `DeckSpec`, one title slide to begin with.
  Where the document is editable, the tools button above it shows the deck's
  own controls (every one of `DECK_CONTROLS`: thumbnails and the slide
  sorter, notes, export and import, present, draw, appearance, the deck's
  fields, template, slides, layout, Edit slide, and its texts edited in
  place) and hides them again; every change made with them is kept in the
  block. Read only, the deck is drawn alone.

Recording with Loom needs a Loom **public app id**. This package keeps none; the host
gives it from its own configuration:

```ts
configExtension(LoomExtension, { publicAppId: process.env.LOOM_PUBLIC_APP_ID });
```

(`<Editor extensions={[…]} />` takes that list, and `<LoomPlugin publicAppId={…} />`
does the same for an editor built with `LexicalComposer`.) Without one, Loom
blocks still show and embed videos; only Record is off. The examples read
`LOOM_PUBLIC_APP_ID` from the shell, or from `.env.local` in this package,
which git ignores (a bare `.env` it does not — keep the id out of that one):

```sh
npm run install:react18                           # once, see below
echo 'LOOM_PUBLIC_APP_ID=…' >> .env.local         # once
npm run start:vite                                # or start:webpack
```

The Loom recorder, `@loomhq/record-sdk`, **runs on React 18**: it imports React
from the page and mounts with `ReactDOM.render`, which React 19 removed. Under
JupyterLab, which shares React 18, nothing is needed. A React 19 page must give
the recorder a React 18 of its own — the SDK is imported only when somebody
presses Record, so without one it is only Record that fails, and the block
says so. This package's dev servers show both ways, with the pair
`npm run install:react18` puts in `vendor/react18`:

- **webpack** (`webpack.config.js`): the SDK and all it imports join a module
  layer, `loom18`, in which `react` and `react-dom` resolve to that pair;
- **Vite** (`vite.config.ts`): a plugin bundles the SDK apart with esbuild,
  every `react` import pointed at that pair, and serves the result wherever
  the source imports the SDK.

## Formats

A document goes in and out of other formats through `src/convert`:

- **Markdown** — `$convertToMarkdownString` / `$convertFromMarkdownString`
  with the package's transformers (tables, images, equations, rules, and
  fenced code as executable Jupyter inputs).
- **nbformat** — `lexicalToNbformat(nodes)` writes a code cell per Jupyter
  input with its outputs and one Markdown cell per run of anything else;
  `nbformatToLexical(notebook, editor)` reads a notebook back (the
  input/output plug-in must be mounted for the code cells).
- **LaTeX** — `$convertToLatexString(transformers?, { document, documentClass,
classOptions, title, author, date })` and `$convertFromLatexString(latex,
transformers?)`, built on transformers shaped after `@lexical/markdown`'s
  (`LATEX_TRANSFORMERS`): the title block (`\title`, `\author`, `\date`,
  `\maketitle`), headings from `\part` to `\subparagraph`, paragraphs and
  text formats, quotes and abstracts, theorem environments and proofs,
  lists, check lists and description lists, listings (`lstlisting`,
  `minted`, `verbatim`), algorithms, tables (`tabular` and friends,
  `\multicolumn` as spanning cells), figures, rules, inline and display
  math (AMS environments included), links, YouTube embeds, footnotes,
  citations and `thebibliography`, TeX dashes and quotes. `\newcommand`
  macros from the preamble are expanded. Columns are read into layout
  nodes: `multicols` (at `\columnbreak`, or evenly), beamer `columns`,
  side-by-side `minipage`s, and the `twocolumn` class option; they are
  written back as `multicols`. Beamer frames become sections and their
  `block`s collapsible boxes; `moderncv` entries and the `letter` class
  (`\opening`, `\closing`, `\signature`, `\ps`) read as prose. A host adds
  a node by adding a transformer. `$importLatex` also returns what the
  preamble said (`LatexDocumentInfo`).
- **LaTeX templates** — `LATEX_TEMPLATES` holds one document per Overleaf
  template category (journal article, bibliography, book, calendar, CV,
  letter, assignment, newsletter, poster, presentation, thesis), each in the
  idiom of the category's best-known template.

- **PDF** — four routes, one extension each, all in the browser and all
  TypeScript (`PdfExportExtension` bundles them; commands and functions in
  `src/extensions/PdfExportExtension.ts`):
  1. `PdfPrintExtension` / `PRINT_PDF_COMMAND` — the rendered document,
     cloned into a hidden iframe with the page's stylesheets and a print
     stylesheet, printed by the browser (what JupyterLab does). Highest
     fidelity; the reader saves as PDF from the dialog.
  2. `PdfDocumentExtension` / `EXPORT_PDF_DOCUMENT_COMMAND` — a vector PDF
     laid out from the document model (`src/convert/pdf`: a small PDF writer
     over the standard 14 fonts, a layout engine for headings, paragraphs,
     lists, code, tables, columns, quotes, boxes). Text stays text; pictures
     — equations through KaTeX, images, drawings, rich outputs — are drawn by
     the browser and placed as JPEGs. Runs headless with `pictures: false`.
  3. `PdfSnapshotExtension` / `EXPORT_PDF_SNAPSHOT_COMMAND` — the editor
     drawn to a canvas with html2canvas and cut into page images at the
     whitest row near each cut. Everything as shown, nothing selectable.
  4. `PdfTypesetExtension` / `EXPORT_PDF_TYPESET_COMMAND` — the document as
     Typst markup (`src/convert/typst`), compiled by the Typst engine in
     WebAssembly, fetched from a CDN on first use (`loadTypstEngine`; both
     URLs configurable). Real typesetting; LaTeX math through the `mitex`
     package from Typst's registry.

The `LexicalFormats` example shows all of them on one document: Markdown
and LaTeX sources you can edit and apply, a live notebook, the nbformat
JSON, and the LaTeX rendered by reading it back into a read-only editor.
The `LexicalLatex` example ("LaTeX Templates") reads each template into an
editable editor beside its source, each written to the other on leaving.
The `LexicalPdf` example ("PDF Export") runs the four PDF routes on the
sample document side by side, with a preview of each result; both other
examples carry an "Export PDF" menu.
