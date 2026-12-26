/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * ComponentPickerMenuPlugin - Slash command menu.
 *
 * The blocks `/` offers; `BlockPickerMenu` draws them and keeps the keys
 * and the typed query while the menu is open.
 */

import type { JSX } from 'react';
import { $createCodeNode } from '@lexical/code';
import { fetchRandomGif } from '../utils/giphy';
import {
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from '@lexical/list';
import { INSERT_EMBED_COMMAND } from '@lexical/react/LexicalAutoEmbedPlugin';
import {
  INSERT_JUPYTER_INPUT_OUTPUT_COMMAND,
  DEFAULT_INITIAL_OUTPUTS,
} from './JupyterInputOutputPlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { INSERT_HORIZONTAL_RULE_COMMAND } from '@lexical/react/LexicalHorizontalRuleNode';
import { useBasicTypeaheadTriggerMatch } from '@lexical/react/LexicalTypeaheadMenuPlugin';
import { $createHeadingNode, $createQuoteNode } from '@lexical/rich-text';
import { $setBlocksType } from '@lexical/selection';
import { INSERT_COLLAPSIBLE_COMMAND } from './CollapsiblePlugin';
import { INSERT_EXCALIDRAW_COMMAND } from './excalidraw';
import { INSERT_DECK_COMMAND } from '../extensions/DeckExtension';
import {
  DESIGN_SVG_BLOCK_TITLE,
  InsertDesignSvgDialog,
} from '../components/InsertDesignSvgDialog';
import { INSERT_LOOM_COMMAND } from '../extensions/LoomExtension';
import { INSERT_SPREADSHEET_COMMAND } from '../extensions/SpreadsheetExtension';
import { INSERT_VIDEO_COMMAND } from '../extensions/VideoExtension';
import { INSERT_TABLE_WITH_DIALOG_COMMAND } from './TablePlugin';
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  FORMAT_ELEMENT_COMMAND,
  TextNode,
} from 'lexical';
import { useCallback, useMemo, useState } from 'react';
import { Kernel } from '@datalayer/jupyter-react';
import {
  ChecklistIcon,
  ChevronDownIcon,
  CodeIcon,
  DashIcon,
  DeviceCameraVideoIcon,
  FileMediaIcon,
  HashIcon,
  ImageIcon,
  ListOrderedIcon,
  ListUnorderedIcon,
  MoveToEndIcon,
  MoveToStartIcon,
  NoteIcon,
  NumberIcon,
  PencilIcon,
  QuoteIcon,
  TableIcon,
  TypographyIcon,
  VideoIcon,
} from '@primer/octicons-react';

import useModal from '../hooks/useModal';
import { BlockPickerMenu, BlockPickerOption } from './BlockPickerMenu';
import { docBlockMatches, useDocBlocks } from '../context/DocBlocksContext';
import { EmbedConfigs } from './AutoEmbedPlugin';
import { InsertEquationDialog } from './EquationsPlugin';
import { INSERT_IMAGE_COMMAND, InsertImageDialog } from './ImagesPlugin';
import { debugLog } from '../utils/debugLog';

class ComponentPickerOption extends BlockPickerOption {
  keywords: Array<string>;
  keyboardShortcut?: string;
  onSelect: (queryString: string) => void;

  constructor(
    title: string,
    options: {
      icon?: JSX.Element;
      keywords?: Array<string>;
      keyboardShortcut?: string;
      onSelect: (queryString: string) => void;
      disabled?: boolean;
    },
  ) {
    super(title, { icon: options.icon, disabled: options.disabled });
    this.keywords = options.keywords || [];
    this.keyboardShortcut = options.keyboardShortcut;
    this.onSelect = options.onSelect.bind(this);
  }
}

export interface ComponentPickerMenuPluginProps {
  kernel?: Kernel;
  initCode?: string;
}

export const ComponentPickerMenuPlugin = ({
  kernel,
  initCode = '',
}: ComponentPickerMenuPluginProps = {}): JSX.Element => {
  const [editor] = useLexicalComposerContext();
  const [modal, showModal] = useModal();
  const [queryString, setQueryString] = useState<string | null>(null);
  // What the host added: after the editor's own, found by title and keywords.
  const blocks = useDocBlocks();

  const checkForTriggerMatch = useBasicTypeaheadTriggerMatch('/', {
    minLength: 0,
  });

  const getDynamicOptions = useCallback(() => {
    const options: Array<ComponentPickerOption> = [];

    if (queryString == null) {
      return options;
    }

    const fullTableRegex = new RegExp(/^([1-9]|10)x([1-9]|10)$/);
    const partialTableRegex = new RegExp(/^([1-9]|10)x?$/);

    const fullTableMatch = fullTableRegex.exec(queryString);
    const partialTableMatch = partialTableRegex.exec(queryString);

    if (fullTableMatch) {
      const [rows, columns] = fullTableMatch[0]
        .split('x')
        .map((n: string) => parseInt(n, 10));

      options.push(
        new ComponentPickerOption(`${rows}x${columns} Table`, {
          icon: <TableIcon size={16} />,
          keywords: ['table'],
          onSelect: () =>
            editor.dispatchCommand(INSERT_TABLE_WITH_DIALOG_COMMAND, undefined),
        }),
      );
    } else if (partialTableMatch) {
      const rows = parseInt(partialTableMatch[0], 10);

      options.push(
        ...Array.from({ length: 5 }, (_, i) => i + 1).map(
          columns =>
            new ComponentPickerOption(`${rows}x${columns} Table`, {
              icon: <TableIcon size={16} />,
              keywords: ['table'],
              onSelect: () =>
                editor.dispatchCommand(
                  INSERT_TABLE_WITH_DIALOG_COMMAND,
                  undefined,
                ),
            }),
        ),
      );
    }

    return options;
  }, [editor, queryString]);

  const options = useMemo(() => {
    const baseOptions = [
      new ComponentPickerOption('Jupyter Cell', {
        icon: <CodeIcon size={16} />,
        keywords: ['javascript', 'python', 'js', 'codeblock', 'jupyter'],
        onSelect: () => {
          editor.dispatchCommand(INSERT_JUPYTER_INPUT_OUTPUT_COMMAND, {
            code: initCode,
            outputs: DEFAULT_INITIAL_OUTPUTS,
            loading: 'Loading...',
          });
        },
      }),
      // Reactive: running it re-runs the document's other Marimo cells that
      // read what it defines, and it re-runs when what it reads changes.
      // Listed but disabled: jupyter-react's default builds leave marimo's
      // runtime out (its build:lib:marimo builds it).
      new ComponentPickerOption('Marimo Cell', {
        icon: <CodeIcon size={16} />,
        keywords: ['marimo', 'reactive', 'python', 'cell'],
        disabled: true,
        onSelect: () => {
          editor.dispatchCommand(INSERT_JUPYTER_INPUT_OUTPUT_COMMAND, {
            code: initCode,
            outputs: DEFAULT_INITIAL_OUTPUTS,
            loading: 'Loading...',
            variant: 'marimo',
          });
        },
      }),
      new ComponentPickerOption('Paragraph', {
        icon: <TypographyIcon size={16} />,
        keywords: ['normal', 'paragraph', 'p', 'text'],
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              $setBlocksType(selection, () => $createParagraphNode());
            }
          }),
      }),
      ...Array.from({ length: 3 }, (_, i) => i + 1).map(
        n =>
          new ComponentPickerOption(`Heading ${n}`, {
            icon: <HashIcon size={16} />,
            keywords: ['heading', 'header', `h${n}`],
            onSelect: () =>
              editor.update(() => {
                const selection = $getSelection();
                if ($isRangeSelection(selection)) {
                  $setBlocksType(selection, () =>
                    // @ts-expect-error Correct types, but since they're dynamic TS doesn't like it.
                    $createHeadingNode(`h${n}`),
                  );
                }
              }),
          }),
      ),
      new ComponentPickerOption('Numbered List', {
        icon: <ListOrderedIcon size={16} />,
        keywords: ['numbered list', 'ordered list', 'ol'],
        onSelect: () =>
          editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined),
      }),
      new ComponentPickerOption('Bulleted List', {
        icon: <ListUnorderedIcon size={16} />,
        keywords: ['bulleted list', 'unordered list', 'ul'],
        onSelect: () =>
          editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined),
      }),
      new ComponentPickerOption('Check List', {
        icon: <ChecklistIcon size={16} />,
        keywords: ['check list', 'todo list'],
        onSelect: () =>
          editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined),
      }),
      new ComponentPickerOption('Table', {
        icon: <TableIcon size={16} />,
        keywords: ['table', 'grid', 'spreadsheet'],
        onSelect: () => {
          debugLog(
            '[ComponentPicker] Table selected, dispatching INSERT_TABLE_WITH_DIALOG_COMMAND',
          );
          editor.dispatchCommand(INSERT_TABLE_WITH_DIALOG_COMMAND, undefined);
        },
      }),
      new ComponentPickerOption('Collapsible Container', {
        icon: <ChevronDownIcon size={16} />,
        keywords: [
          'collapsible',
          'collapse',
          'expand',
          'toggle',
          'accordion',
          'container',
        ],
        onSelect: () =>
          editor.dispatchCommand(INSERT_COLLAPSIBLE_COMMAND, undefined),
      }),
      new ComponentPickerOption('Excalidraw', {
        icon: <PencilIcon size={16} />,
        keywords: [
          'excalidraw',
          'drawing',
          'diagram',
          'sketch',
          'whiteboard',
          'draw',
        ],
        onSelect: () =>
          editor.dispatchCommand(INSERT_EXCALIDRAW_COMMAND, undefined),
      }),
      // Recorded by the browser, kept in the page's memory: lost on reload.
      new ComponentPickerOption('Video', {
        icon: <DeviceCameraVideoIcon size={16} />,
        keywords: [
          'video',
          'record',
          'recording',
          'screen',
          'camera',
          'webcam',
        ],
        onSelect: () => editor.dispatchCommand(INSERT_VIDEO_COMMAND, undefined),
      }),
      // Recorded with Loom, saved to the author's Loom account.
      new ComponentPickerOption('Loom Video', {
        icon: <VideoIcon size={16} />,
        keywords: ['loom', 'video', 'record', 'recording', 'screen'],
        onSelect: () => editor.dispatchCommand(INSERT_LOOM_COMMAND, undefined),
      }),
      new ComponentPickerOption('Deck Slide', {
        icon: <FileMediaIcon size={16} />,
        keywords: ['deck', 'slide', 'slides', 'presentation', 'pitch'],
        onSelect: () => editor.dispatchCommand(INSERT_DECK_COMMAND, undefined),
      }),
      // An SVG of the Datalayer design library, picked from its thumbnails.
      new ComponentPickerOption(DESIGN_SVG_BLOCK_TITLE, {
        icon: <ImageIcon size={16} />,
        keywords: [
          'svg',
          'design',
          'illustration',
          'drawing',
          'picture',
          'datalayer',
        ],
        onSelect: () =>
          showModal(
            'Insert a Design SVG',
            onClose => (
              <InsertDesignSvgDialog activeEditor={editor} onClose={onClose} />
            ),
            false,
            'xlarge',
          ),
      }),
      // A workbook drawn and edited in place by @datalayer/cells.
      new ComponentPickerOption('Spreadsheet', {
        icon: <NumberIcon size={16} />,
        keywords: [
          'spreadsheet',
          'sheet',
          'workbook',
          'cells',
          'formula',
          'excel',
        ],
        onSelect: () =>
          editor.dispatchCommand(INSERT_SPREADSHEET_COMMAND, undefined),
      }),
      new ComponentPickerOption('Quote', {
        icon: <QuoteIcon size={16} />,
        keywords: ['block quote'],
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) {
              $setBlocksType(selection, () => $createQuoteNode());
            }
          }),
      }),
      new ComponentPickerOption('Code', {
        icon: <CodeIcon size={16} />,
        keywords: ['javascript', 'python', 'js', 'codeblock'],
        onSelect: () =>
          editor.update(() => {
            const selection = $getSelection();

            if ($isRangeSelection(selection)) {
              if (selection.isCollapsed()) {
                $setBlocksType(selection, () => $createCodeNode());
              } else {
                const textContent = selection.getTextContent();
                const codeNode = $createCodeNode();
                selection.insertNodes([codeNode]);
                selection.insertRawText(textContent);
              }
            }
          }),
      }),
      new ComponentPickerOption('Divider', {
        icon: <DashIcon size={16} />,
        keywords: ['horizontal rule', 'divider', 'hr'],
        onSelect: () =>
          editor.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, undefined),
      }),
      ...EmbedConfigs.map(
        embedConfig =>
          new ComponentPickerOption(`Embed ${embedConfig.contentName}`, {
            icon: embedConfig.icon,
            keywords: [...embedConfig.keywords, 'embed'],
            onSelect: () =>
              editor.dispatchCommand(INSERT_EMBED_COMMAND, embedConfig.type),
          }),
      ),
      new ComponentPickerOption('Equation', {
        icon: <NoteIcon size={16} />,
        keywords: ['equation', 'latex', 'math'],
        onSelect: () =>
          showModal('Insert Equation', onClose => (
            <InsertEquationDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
      new ComponentPickerOption('GIF', {
        icon: <FileMediaIcon size={16} />,
        keywords: ['gif', 'animate', 'image', 'file'],
        onSelect: () => {
          fetchRandomGif().then(result => {
            if (result) {
              editor.dispatchCommand(INSERT_IMAGE_COMMAND, result);
            }
          });
        },
      }),
      new ComponentPickerOption('Image', {
        icon: <FileMediaIcon size={16} />,
        keywords: ['image', 'photo', 'picture', 'file'],
        onSelect: () =>
          showModal('Insert Image', onClose => (
            <InsertImageDialog activeEditor={editor} onClose={onClose} />
          )),
      }),
      ...(['left', 'center', 'right', 'justify'] as const).map(
        alignment =>
          new ComponentPickerOption(`Align ${alignment}`, {
            icon:
              alignment === 'left' ? (
                <MoveToStartIcon size={16} />
              ) : alignment === 'right' ? (
                <MoveToEndIcon size={16} />
              ) : (
                <DashIcon size={16} />
              ),
            keywords: ['align', 'justify', alignment],
            onSelect: () =>
              editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, alignment),
          }),
      ),
    ];

    const dynamicOptions = getDynamicOptions();
    const blockOptions = blocks
      .filter(block => !queryString || docBlockMatches(block, queryString))
      .map(
        block =>
          new ComponentPickerOption(block.title, {
            icon: block.icon ? <block.icon size={16} /> : undefined,
            keywords: block.keywords,
            onSelect: () => block.insert(editor),
          }),
      );

    return queryString
      ? [
          ...dynamicOptions,
          ...baseOptions.filter(option => {
            return new RegExp(queryString, 'gi').exec(option.title) ||
              option.keywords != null
              ? option.keywords.some(keyword =>
                  new RegExp(queryString, 'gi').exec(keyword),
                )
              : false;
          }),
          ...blockOptions,
        ]
      : [...baseOptions, ...blockOptions];
  }, [
    editor,
    getDynamicOptions,
    queryString,
    showModal,
    kernel,
    initCode,
    blocks,
  ]);

  const onSelectOption = useCallback(
    (
      selectedOption: ComponentPickerOption,
      nodeToRemove: TextNode | null,
      closeMenu: () => void,
      matchingString: string,
    ) => {
      if (selectedOption.disabled) {
        return;
      }

      editor.update(() => {
        if (nodeToRemove) {
          nodeToRemove.remove();
        }
        selectedOption.onSelect(matchingString);
        closeMenu();
      });
    },
    [editor],
  );

  return (
    <BlockPickerMenu<ComponentPickerOption>
      onQueryChange={setQueryString}
      onSelectOption={onSelectOption}
      triggerFn={checkForTriggerMatch}
      options={options}
    >
      {modal}
    </BlockPickerMenu>
  );
};

export default ComponentPickerMenuPlugin;
