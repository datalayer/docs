/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Modal - Uses Primer React's Dialog component.
 * Keeps the same export signature so all consumers work unchanged.
 */

import type { JSX } from 'react';
import { ReactNode } from 'react';
import { Dialog } from '@primer/react';

export type ModalWidth = 'small' | 'medium' | 'large' | 'xlarge';

export const Modal = ({
  onClose,
  children,
  title,
  closeOnClickOutside: _closeOnClickOutside = false,
  width = 'medium',
}: {
  children: ReactNode;
  closeOnClickOutside?: boolean;
  onClose: () => void;
  title: string;
  /** Primer's Dialog widths; a picker of many vignettes takes `xlarge`. */
  width?: ModalWidth;
}): JSX.Element => {
  return (
    <Dialog
      title={title}
      onClose={() => onClose()}
      width={width}
      height="auto"
    >
      {children}
    </Dialog>
  );
};

export default Modal;
