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
datalayer docs share research/notes # a link to one document: --access view (default) or update
datalayer docs unshare <link id>    # take a link away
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

The same MCP server has the **`documents` toolset**, for an agent outside the
page (one in a terminal or an editor, connected to
`http://127.0.0.1:<port>/mcp?documents`): `document_list`, `document_read`,
`document_read_block`, `document_insert_paragraph`, `document_insert_heading`,
`document_insert_quote`, `document_insert_code`, `document_insert_jupyter_cell`,
`document_insert_block`, `document_set_block_text`, `document_move_block`,
`document_delete_block` and `document_get_presence`. A tool joins the
document's room as a peer and stays in it: you see the agent in the block it
edits, each edit is one small change in the room (a block inserted, moved,
its text changed), never the document written again, and the server writes
the `.docs` file from the room as it does for your own edits. These are the
tools the Datalayer MCP server serves for a document kept in a space
(`https://mcp.datalayer.run/mcp?documents`): the toolset ships with this
package (`datalayer_docs.toolset`, the `datalayer-docs` entry point of
`reactor.mcp.extensions`) and any reactor MCP server that has the package
installed can serve it.

**`document_show`** draws the document in the conversation, where the
conversation is drawn by a host of
[MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (Claude, VS
Code, the Datalayer chat); elsewhere it answers one sentence. The page
(`ui://datalayer-docs/view.html`) is one small document (6 kB of script, no
editor) that holds no token and fetches nothing: it draws the run of blocks
the tool answered (200 by default) and asks the host for the next run or a
fresh one, as a call of `document_show` checked like any other. It does not
follow the document while people edit it: Refresh draws it again. Every text
is written as text, a link is opened by the host, and only a picture written
in the document is drawn. Drawings, videos, embedded decks and spreadsheets,
and outputs that are markup are named where they stand, not drawn, and are
not sent to the page.

### Two tabs, one document

A document open in two tabs of `docs server` is edited together: each tab
sees the other's changes as they are typed, its caret and its selection in
its color under its name, and the document's header lists who else is
there. Nothing is to be switched on.

To see it without a second tab, sign in to Datalayer (the agent's sign-in)
and switch on **Split view** in the header: the open document is shown
beside itself, the second side on a connection of its own to the room.
Each side lists two people, both you, and draws the other side's caret and
selection; what is typed on one side reaches the other through the server.
It is offered on a document the server keeps and on a document of one of
your Datalayer spaces alike: there the two sides are two connections to the
document's room on Datalayer (see below).

Each document is a room of [`loro-sync`](https://github.com/datalayer/loro-sync),
one websocket per open document. The routes have the shape of the Datalayer
cloud's, so the interface opens a local document and a cloud one the same
way:

| Route | |
| --- | --- |
| `GET /sync/document/{id}` | The door: `{endpoint, kind, token, access}`. The room is at `<endpoint>/<kind>/<id>?token=<token>` |
| `WS /sync/ws/document/{id}` | The room |
| `GET /sync/user` | Who you are in a room: `{id, name, color, owner}` |
| `GET`, `POST /sync/shares/document/{id}` | The links of a document; make one (`{"access": "view" \| "update"}`) |
| `DELETE /sync/shares/{link id}` | Take a link away: whoever came through it is out at once |

The room is written back to the document's `.docs` file a few seconds after
a change and when the last tab leaves, so `docs text`, `docs show` and every
other tool read what was typed. Its history (what lets a tab that lost the
connection catch up) is kept in `<docs dir>/.sync`, with the links, unless
a state directory is named: `docs server --state-dir <dir>`, or
`DATALAYER_DOCS_STATE_DIR` for every command. With one, the folder of
documents holds its `.docs` files and nothing else, which suits a folder
under version control. A document replaced
through the API, a command or an agent while it is open is replaced in the
room, for every tab; a `.docs` file changed by another program while nobody
has it open is read again at the next opening.

**Who you are.** The server has no accounts. You are the OS user, or the
name given with `--user-name` (or `$DATALAYER_DOCS_USER`), in a color that
is always the same for a name. Two tabs under one name are one person: each
draws the other's caret, and neither lists the other. Open a tab as
somebody else with `?as=<name>` in its address to see both in the header.

**Sharing.** *Share* in a document's header copies a link to **view** it or
to **edit** it (`datalayer docs share <id>` prints one), and *Remove its
links* takes them all away. A link carries a token that opens that
document's room and no other: a view link's holder reads the document as it
changes and is seen in it, and the room refuses what they type; the editor
says *View only*. The token is shown once and only its hash is kept.

What a link is not: the server listens on a loopback interface only and has
no sign-in, so a link works in another browser of your machine, or for
somebody you let in through a tunnel you run. Whoever reaches the server
without a link is you, and may read and change every document through the
API: a link limits what its holder is offered, it does not protect a
document from somebody who can reach the server. Sharing with people, by
name, with a sign-in, is what the Datalayer cloud does.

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
| `collaboration` | the document as a room, edited with others: see below |
| `blocks` | `DocBlock`s for the insert menus (what `DocBlocks` takes) |
| `extensions` | more Lexical extensions, or the bundled ones configured |
| `id`, `serviceManager` | for the agent's block tools and a Jupyter server's kernels |
| `runtimeEnabled`, `lite` | run the code cells (off by default), on a kernel in the browser with `lite` |
| `height`, `fallback` | the scrolling area's height; what is shown while the editor loads |

`DocumentEmbed`, of the same entry, is the framed, save-nothing embed of a
documentation page.

### A collaborative document

`Editor` and `DocEditor` take one prop, `collaboration`: a `document` room
of [`@datalayer/loro-sync`](https://github.com/datalayer/loro-sync) the host
joined, or the options of one for the editor to join while it is mounted.
Without it the document is edited alone.

```tsx
import { Editor, doorRoomOptions, fetchDocRoomDoor } from '@datalayer/docs';

// Once per document opened: the door says where the room is.
const options = await doorRoomOptions(
  () => fetchDocRoomDoor(`${spacerUrl}/api/spacer/v1/sync/document/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  }),
  id,
  { id: user.uid, name: user.displayName, color: user.color, avatarUrl: user.avatarUrl },
);

<Editor id={id} collaboration={options} />;
```

or, for a host that also uses the room itself:

```tsx
import { useRoom } from '@datalayer/loro-sync/react';

const { room } = useRoom({ ...options, kind: 'document' });
{room && <Editor id={id} collaboration={room} />}
```

- **One websocket per open document.** The room is joined once per address
  and document, whatever is rendered again; options made again on a render
  join nothing. The binding and the list of people share it.
- **The door is not asked again** but when the room reconnects, for a token
  that is still good: `doorRoomOptions` gives the first connection the token
  of the answer it already has.
- **The room says what the editor holds.** `initialEditorState` (`content`
  for `DocEditor`) is not read; the editor shows the document's skeleton
  until the room has sent it. Rooms are seeded by their server, never by an
  editor.
- **Presence.** The others are listed in the editor's header (`Collaborators`
  of `@datalayer/primer-addons`), and their carets and selections are drawn
  in the text, in their color under their name. Presence is throttled by
  the room (50 ms).
- **Access.** In a `view` room the editor takes no input and its header
  says *View only*. A room refused for good (no access, another kind) is
  said in place of the document, and not retried.
- **Undo** is the room's: it undoes your changes, not the others'.
- **Comments** are nodes of the document (`CommentThreadNode`): in a room
  they reach the others like any other node, with no channel of their own.
  A host that keeps comments in a service passes `CommentPlugin` an
  `ApiCommentStore` instead.
- **Loaded on first use.** The room's code and its CRDT are fetched when an
  editor is given a `collaboration`, not before.

In the Reactor plugin, `docsShellPlugins({ backendUrl, collaboration })`
makes the backend's documents rooms: `collaboration` is `{door(id), user,
links?}`, and `localDocsCollaboration(backendUrl, syncUrl)` is the one of
`datalayer docs server`. `spaces` makes the documents of a space rooms too:
`{source, door(artifact), user()}`, and
`datalayerDocsCollaboration({ spacerUrl, token, user })` is the one of the
Datalayer spaces, asking the door above as the person signed in.

The plugin opens the documents of the reader's Datalayer spaces: it
contributes an opener for `document` artifacts to the reactor's
`ArtifactOpeners` (see
the [Datalayer Spaces plugin](https://datalayer.ai/agentspecs/ui/spaces) of `@datalayer/agent-runtimes`).
`docs server` mounts the spaces plugin in its sidebar: once signed in to
Datalayer, browse your spaces as a tree or a list and open a document; it is
listed under the space's name, and deleting it takes it off the list only.

A document of a space is edited **in its room on Datalayer**, the one the
Datalayer editor joins: whoever else has it open, there or here, sees each
change as it is typed, with carets and selections, and **Split view** shows
it beside itself. The room is what the document is: Datalayer keeps it and
writes the document's file from it, and nothing is saved back from this
page, so a copy held here can never overwrite what somebody else typed.
Opening asks the document's door once (`GET
/api/spacer/v1/sync/document/{uid}`, as you), beside the read of the
document, then joins the room.

- If the document is shared with you **to view** only, it opens read-only,
  on both sides of a split view, and its header says "View only".
- If it is **not shared** with you, if your session has ended, or if the
  room cannot be reached, the page says why and opens nothing: the document
  is never edited as an unsynced copy instead.
- A command that replaces the document whole (the agent's, or Import) does
  so through the editor on screen, as one edit the room hears; the document
  must be the one open.

A host that gives the plugin no `spaces` keeps the former behaviour: the
document is a copy, each change written back to the space.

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
the toolbar, the comments panel and the collaboration.

Every extension keeps a React plug-in of the same name in `src/plugins` for an
editor still built with `LexicalComposer`; the plug-in is a thin wrapper over
the extension's `register…` function, so both paths share one implementation.

## Video and deck blocks

Two block types come with the bundle, and with `/` in the editor:

- **Video** (`VideoExtension`, `VideoNode`): records the screen or the camera
  with the browser's own `MediaRecorder` — no account, no key, no upload. The
  file stays in the page's memory: **it is lost when the page reloads**, and
  nobody else editing the document sees it. Download keeps a copy. After a
  reload the block says its video is gone rather than pretending it never was.
- **Deck Slide** (`DeckExtension`, `DeckNode`): a deck drawn by
  `@datalayer/decks` from its `DeckSpec`, one title slide to begin with.
  Where the document is editable, the tools button above it shows the deck's
  own controls (every one of `DECK_CONTROLS`: thumbnails and the slide
  sorter, notes, export and import, present, draw, appearance, the deck's
  fields, template, slides, layout, Edit slide, and its texts edited in
  place) and hides them again; every change made with them is kept in the
  block. Read only, the deck is drawn alone.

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
