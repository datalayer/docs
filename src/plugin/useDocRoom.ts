/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The room of the open document, from its door.
 *
 * The door is asked once per document opened, and once more when the
 * document is replaced by a command (its editor starts again, under another
 * key); never on a render. An answer that comes back after the reader moved
 * to another document is dropped. A refusal is kept as what it said.
 *
 * @module plugin/useDocRoom
 */

import { useEffect, useState } from 'react';
import { doorRoomOptions, type DocRoomOptions } from '../collaboration/room';
import type { DocsCollaboration } from '../collaboration/localServer';
import { setDocViewOnly } from './store';

export type DocRoomState = {
  /** The room's options, once the door answered. */
  options?: DocRoomOptions;
  /** What the door said when it refused. */
  error?: string;
};

/**
 * @param collaboration What opens rooms; without it there is none.
 * @param id The document, or none open.
 * @param key What the editor is keyed by: the document and how many times it was replaced.
 * @returns Nothing while the door is asked (and for a document that is no room).
 */
export const useDocRoom = (
  collaboration: DocsCollaboration | undefined,
  id: string | undefined,
  key: string | undefined,
): DocRoomState | undefined => {
  const [room, setRoom] = useState<DocRoomState & { key: string }>();
  useEffect(() => {
    if (!collaboration || !id || !key) {
      return;
    }
    let current = true;
    doorRoomOptions(() => collaboration.door(id), id, collaboration.user).then(
      options => {
        if (current) {
          // A view room: the header's commands that write are off too.
          setDocViewOnly(id, options.readOnly === true);
          setRoom({ key, options });
        }
      },
      (error: unknown) => {
        if (current) {
          setRoom({
            key,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [collaboration, id, key]);
  return collaboration && key && room?.key === key ? room : undefined;
};
