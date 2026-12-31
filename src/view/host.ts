/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the page of a kind is given by the frame that hosts it
 * (`loro_sync.mcp.pages`): the conversation's host, as far as a drawing may
 * reach it.
 *
 * @module view/host
 */

/** What a drawing may ask of the conversation's host. */
export type ViewHost = {
  /** The host's colour scheme. */
  readonly theme: 'light' | 'dark';
  /** A call is under way: the page's controls are off. */
  readonly busy: boolean;
  /** The host passes the page's calls on. Without it the page draws what it was handed and offers nothing more. */
  readonly calls: boolean;
  /** Call the show tool again with what was asked and what changed; its result is drawn in place. */
  show(changed?: Record<string, unknown>): Promise<boolean>;
  /** Ask the host to open a link (`https`, `http`, `mailto`). */
  open(url: string): void;
};

/** What draws one artifact: called with each result of the show tool. */
export type DatalayerView<Data> = {
  render(root: HTMLElement, data: Data, host: ViewHost): void;
};

declare global {
  interface Window {
    datalayerView?: DatalayerView<never>;
  }
}
