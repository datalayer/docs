/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A piece of evidence in a report.
 *
 * An output added to the report from a notebook cell keeps where it came
 * from: the launch, the run, the task, the notebook and the cell, the
 * notebook's version, the dataset revision, who added it and when. The
 * output is shown as it was, and the provenance opens on request. The
 * Jupyter output node has no place for this, so a report carries its
 * evidence in a node of its own.
 *
 * Where "Open source cell" goes is the host's: only it knows its routes. It
 * hands `sourceCellHref` down through `OrchestrationRenderersContext`, and a
 * host that provides none shows the evidence without the link.
 *
 * @module nodes/ReportEvidenceNode
 */

import type { JSX } from 'react';
import { useState } from 'react';
import { Box } from '@datalayer/primer-addons';
import {
  DecoratorNode,
  type EditorConfig,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical';
import { useOrchestrationRenderers } from '../context/OrchestrationRenderersContext';

/** Where a piece of evidence came from. */
export type EvidenceProvenance = {
  launch_uid: string;
  run_uid: string;
  case_id: string;
  notebook_uid: string;
  cell_id: string;
  notebook_version_uid: string;
  dataset_revision_uid: string;
  author_uid: string;
  timestamp: string;
  investigation_uid?: string;
};

export const PROVENANCE_FIELDS: Array<keyof EvidenceProvenance> = [
  'launch_uid',
  'run_uid',
  'case_id',
  'notebook_uid',
  'cell_id',
  'notebook_version_uid',
  'dataset_revision_uid',
  'author_uid',
  'timestamp',
];

/** One Jupyter output, as nbformat writes it. */
export type EvidenceOutput = {
  output_type: string;
  data?: Record<string, unknown>;
  text?: string | string[];
  name?: string;
  [key: string]: unknown;
};

export type EvidencePayload = {
  /** The code that produced the output. */
  source: string;
  outputs: EvidenceOutput[];
  provenance: EvidenceProvenance;
  caption?: string;
};

/** The node's type; documents in rooms carry it, so it never changes. */
export const REPORT_EVIDENCE_TYPE = 'report-evidence';

export type SerializedReportEvidenceNode = Spread<
  {
    type: typeof REPORT_EVIDENCE_TYPE;
    version: 1;
    source: string;
    outputs: EvidenceOutput[];
    provenance: EvidenceProvenance;
    caption: string;
  },
  SerializedLexicalNode
>;

const textOf = (value: unknown): string =>
  Array.isArray(value) ? value.join('') : String(value ?? '');

const OutputView = ({
  output,
}: {
  output: EvidenceOutput;
}): JSX.Element | null => {
  const data = output.data || {};
  if (typeof data['image/png'] === 'string') {
    return (
      <img
        alt=""
        src={`data:image/png;base64,${data['image/png']}`}
        style={{ maxWidth: '100%' }}
      />
    );
  }
  if (typeof data['image/svg+xml'] === 'string') {
    return (
      <Box
        dangerouslySetInnerHTML={{ __html: String(data['image/svg+xml']) }}
      />
    );
  }
  if (
    typeof data['text/html'] === 'string' ||
    Array.isArray(data['text/html'])
  ) {
    return (
      <Box dangerouslySetInnerHTML={{ __html: textOf(data['text/html']) }} />
    );
  }
  if (data['application/json'] !== undefined) {
    return (
      <Box as="pre">{JSON.stringify(data['application/json'], null, 2)}</Box>
    );
  }
  if (data['text/plain'] !== undefined) {
    return <Box as="pre">{textOf(data['text/plain'])}</Box>;
  }
  if (output.text !== undefined) {
    return <Box as="pre">{textOf(output.text)}</Box>;
  }
  return null;
};

/** The evidence as the reader sees it: the outputs, then the provenance on request. */
export function ReportEvidence({
  payload,
}: {
  payload: EvidencePayload;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const { sourceCellHref } = useOrchestrationRenderers();
  const { provenance } = payload;
  return (
    <Box
      as="figure"
      className="report-evidence"
      data-report-evidence
      data-case={provenance.case_id}
      mx={0}
      my={2}
      p={2}
      border="1px solid"
      borderColor="border.default"
      borderRadius={2}
    >
      {payload.outputs.map((output, index) => (
        <OutputView key={index} output={output} />
      ))}
      <Box
        as="figcaption"
        display="flex"
        gap={3}
        alignItems="center"
        fontSize={0}
        mt={2}
      >
        <Box as="span">
          Evidence
          {provenance.case_id ? ` · task ${provenance.case_id}` : ''}
          {provenance.run_uid ? ` · run ${provenance.run_uid.slice(-6)}` : ''}
          {payload.caption ? ` · ${payload.caption}` : ''}
        </Box>
        {sourceCellHref ? (
          <a href={sourceCellHref(provenance)} data-open-source-cell>
            Open source cell
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(value => !value)}
          data-provenance-toggle
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            textDecoration: 'underline',
            padding: 0,
          }}
        >
          {open ? 'Hide provenance' : 'Provenance'}
        </button>
      </Box>
      {open ? (
        <Box data-provenance fontSize={0} mt={2}>
          <Box as="pre" sx={{ whiteSpace: 'pre-wrap' }}>
            {payload.source}
          </Box>
          <Box
            as="dl"
            display="grid"
            m={0}
            sx={{ gridTemplateColumns: 'max-content 1fr', gap: '2px 12px' }}
          >
            {PROVENANCE_FIELDS.map(field => (
              <Box key={field} display="contents">
                <Box as="dt">{field.replace(/_/g, ' ')}</Box>
                <Box as="dd" m={0}>
                  {provenance[field] || '—'}
                </Box>
              </Box>
            ))}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

export class ReportEvidenceNode extends DecoratorNode<JSX.Element> {
  __payload: EvidencePayload;

  static getType(): string {
    return REPORT_EVIDENCE_TYPE;
  }

  static clone(node: ReportEvidenceNode): ReportEvidenceNode {
    return new ReportEvidenceNode(node.__payload, node.__key);
  }

  static importJSON(
    serialized: SerializedReportEvidenceNode,
  ): ReportEvidenceNode {
    return $createReportEvidenceNode({
      source: serialized.source,
      outputs: serialized.outputs,
      provenance: serialized.provenance,
      caption: serialized.caption,
    }).updateFromJSON(serialized);
  }

  constructor(payload: EvidencePayload, key?: NodeKey) {
    super(key);
    this.__payload = payload;
  }

  exportJSON(): SerializedReportEvidenceNode {
    return {
      ...super.exportJSON(),
      type: REPORT_EVIDENCE_TYPE,
      version: 1,
      source: this.__payload.source,
      outputs: this.__payload.outputs,
      provenance: this.__payload.provenance,
      caption: this.__payload.caption || '',
    };
  }

  getPayload(): EvidencePayload {
    return this.getLatest().__payload;
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const element = document.createElement('div');
    element.className = 'report-evidence-node';
    return element;
  }

  updateDOM(): boolean {
    return false;
  }

  // A block on the root, like an image: the root refuses inline decorators.
  isInline(): boolean {
    return false;
  }

  isIsolated(): boolean {
    return true;
  }

  decorate(): JSX.Element {
    return <ReportEvidence payload={this.__payload} />;
  }
}

export function $createReportEvidenceNode(
  payload: EvidencePayload,
): ReportEvidenceNode {
  return new ReportEvidenceNode({
    ...payload,
    caption: payload.caption || '',
  });
}

export function $isReportEvidenceNode(
  node: LexicalNode | null | undefined,
): node is ReportEvidenceNode {
  return node instanceof ReportEvidenceNode;
}
