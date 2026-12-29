/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Reports and their evidence, as a Lexical extension.
 *
 * Registers `ReportEvidenceNode`, answers `ADD_EVIDENCE_TO_REPORT_COMMAND`
 * (payload: a cell's outputs and where they came from) by putting a piece of
 * evidence at the selection, or at the end when nothing is selected, and
 * locks the blocks a generated report marked as evidence (see
 * `ReportEvidenceLock`). The command is what a toolbar button, an agent tool
 * and a test all dispatch.
 *
 * Every host of a Datalayer document has it through
 * `JupyterLexicalExtension`: an editor missing one node type of a room
 * cannot read the room at all.
 *
 * @module extensions/ReportEvidenceExtension
 */

import { $insertNodeToNearestRoot, mergeRegister } from '@lexical/utils';
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_EDITOR,
  createCommand,
  defineExtension,
  type LexicalCommand,
  type LexicalEditor,
} from 'lexical';
import {
  $createReportEvidenceNode,
  ReportEvidenceNode,
  type EvidencePayload,
  type EvidenceProvenance,
} from '../nodes/ReportEvidenceNode';
import { registerEvidenceLock } from './ReportEvidenceLock';

/** Add a cell's outputs to the report, with where they came from. */
export const ADD_EVIDENCE_TO_REPORT_COMMAND: LexicalCommand<EvidencePayload> =
  createCommand('ADD_EVIDENCE_TO_REPORT');

/** Insert a piece of evidence where the reader is, or at the end. */
export function $insertReportEvidence(payload: EvidencePayload): void {
  const node = $createReportEvidenceNode(payload);
  if ($isRangeSelection($getSelection())) {
    $insertNodeToNearestRoot(node);
    return;
  }
  $getRoot().append(node);
}

/**
 * Handle `ADD_EVIDENCE_TO_REPORT_COMMAND` on `editor`.
 *
 * @returns The function that removes the handler again.
 */
export function registerReportEvidence(editor: LexicalEditor): () => void {
  if (!editor.hasNodes([ReportEvidenceNode])) {
    throw new Error(
      'ReportEvidenceExtension: ReportEvidenceNode not registered on editor',
    );
  }
  return editor.registerCommand(
    ADD_EVIDENCE_TO_REPORT_COMMAND,
    payload => {
      // A command runs inside an update; the insertion happens right here.
      $insertReportEvidence(payload);
      return true;
    },
    COMMAND_PRIORITY_EDITOR,
  );
}

/** The provenance of an output, with what the caller knows filled in. */
export function evidenceProvenance(
  partial: Partial<EvidenceProvenance>,
  now: () => string = () => new Date().toISOString(),
): EvidenceProvenance {
  return {
    launch_uid: partial.launch_uid || '',
    run_uid: partial.run_uid || '',
    case_id: partial.case_id || '',
    notebook_uid: partial.notebook_uid || '',
    cell_id: partial.cell_id || '',
    notebook_version_uid: partial.notebook_version_uid || '',
    dataset_revision_uid: partial.dataset_revision_uid || '',
    author_uid: partial.author_uid || '',
    timestamp: partial.timestamp || now(),
    investigation_uid: partial.investigation_uid || '',
  };
}

export const ReportEvidenceExtension = defineExtension({
  name: '@datalayer/docs/ReportEvidence',
  nodes: () => [ReportEvidenceNode],
  register: (editor: LexicalEditor) =>
    mergeRegister(registerReportEvidence(editor), registerEvidenceLock(editor)),
});
