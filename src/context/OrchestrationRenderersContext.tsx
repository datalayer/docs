/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a host draws for the orchestration nodes of a document.
 *
 * An execution tree node stores which execution it is about and nothing more:
 * the tree itself is live — states, workers, artifacts — and only the host can
 * reach the service that knows it. So the host hands the renderer down, the
 * way it hands down what a YouTube embed does on click, and a document opened
 * where nobody provides one still says which execution it is about. The same
 * goes for the way back from a report's evidence to the cell it came from.
 *
 * @module context/OrchestrationRenderersContext
 */

import { createContext, useContext, type ReactNode } from 'react';
import type { EvidenceProvenance } from '../nodes/ReportEvidenceNode';

export interface OrchestrationRenderers {
  /** The live tree of one execution. */
  renderExecutionTree?: (props: { executionId: string }) => ReactNode;
  /**
   * Where "Open source cell" of a report's evidence goes: the notebook cell
   * that produced it, in the host's routes. A host without one shows the
   * evidence without the link.
   */
  sourceCellHref?: (provenance: EvidenceProvenance) => string;
}

export const OrchestrationRenderersContext =
  createContext<OrchestrationRenderers>({});

export function useOrchestrationRenderers(): OrchestrationRenderers {
  return useContext(OrchestrationRenderersContext);
}
