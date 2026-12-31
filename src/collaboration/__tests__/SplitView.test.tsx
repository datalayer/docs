/**
 * @jest-environment jsdom
 */
/*
 * Copyright (c) 2021-Present Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The split view: offered to who is signed in while a document in a room
 * (the server's, or its space's: `spaceDocs.test.ts` opens one) is open; its second connection the same person under an id of its own; the
 * second side mounted while the view is split and only then, the first one
 * never made again.
 */

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

import { act, useContext, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('@datalayer/primer-addons', () => {
  const react = jest.requireActual('react');
  return {
    __esModule: true,
    Box: ({ as = 'div', sx: _sx, children, ...rest }: any) =>
      react.createElement(as, rest, children),
  };
});
jest.mock('@primer/react', () => {
  const react = jest.requireActual('react');
  return {
    __esModule: true,
    Text: ({ sx: _sx, as = 'span', children, ...rest }: any) =>
      react.createElement(as, rest, children),
    ToggleSwitch: ({ checked, disabled, onClick, ...rest }: any) =>
      react.createElement('button', {
        role: 'switch',
        'aria-checked': String(!!checked),
        'aria-labelledby': rest['aria-labelledby'],
        disabled,
        onClick,
      }),
  };
});

import { SplitView, SplitViewToggle } from '../SplitView';
import { CollaborationSelfContext } from '../state';
import {
  SPLIT_VIEW_ID_SUFFIX,
  isSplitView,
  splitViewOffer,
  splitViewUser,
} from '../splitViewState';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('what the page offers', () => {
  it('nothing to who is not signed in, nor while no document is open', () => {
    expect(splitViewOffer({ signedIn: false, open: true, room: true })).toBe(
      'hidden',
    );
    expect(splitViewOffer({ signedIn: true, open: false, room: false })).toBe(
      'hidden',
    );
  });

  it('a toggle to who is signed in: switched only for a document in a room', () => {
    expect(splitViewOffer({ signedIn: true, open: true, room: true })).toBe(
      'available',
    );
    expect(splitViewOffer({ signedIn: true, open: true, room: false })).toBe(
      'unavailable',
    );
  });

  it('is split only while asked for and offered: signing out closes it', () => {
    expect(isSplitView(true, 'available')).toBe(true);
    expect(isSplitView(false, 'available')).toBe(false);
    expect(isSplitView(true, 'unavailable')).toBe(false);
    expect(isSplitView(true, 'hidden')).toBe(false);
  });
});

describe('the second connection', () => {
  it('is the same person under an id of its own', () => {
    const user = {
      id: 'u-ada',
      name: 'Ada Lovelace',
      color: '#8250df',
      avatarUrl: 'https://example.test/ada.png',
    };
    const second = splitViewUser(user);
    expect(second).toEqual({ ...user, id: `u-ada${SPLIT_VIEW_ID_SUFFIX}` });
    expect(second.id).not.toBe(user.id);
    // The person given is not changed: the first connection keeps its id.
    expect(user.id).toBe('u-ada');
  });
});

describe('the toggle', () => {
  const show = (
    offer: 'hidden' | 'unavailable' | 'available',
    checked: boolean,
    onChange: (checked: boolean) => void,
  ) =>
    act(() =>
      root.render(
        <SplitViewToggle
          offer={offer}
          checked={checked}
          onChange={onChange}
          unavailable="In no room."
        />,
      ),
    );
  const toggle = () =>
    host.querySelector('[role="switch"]') as HTMLButtonElement | null;

  it('is not drawn when nothing is offered', () => {
    show('hidden', false, () => undefined);
    expect(host.textContent).toBe('');
  });

  it('is labelled "Split view" and asks for the other state', () => {
    const asked: boolean[] = [];
    show('available', false, checked => asked.push(checked));
    const labelled = toggle()!.getAttribute('aria-labelledby')!;
    expect(document.getElementById(labelled)!.textContent).toBe('Split view');
    act(() => toggle()!.click());
    show('available', true, checked => asked.push(checked));
    expect(toggle()!.getAttribute('aria-checked')).toBe('true');
    act(() => toggle()!.click());
    expect(asked).toEqual([true, false]);
  });

  it('cannot be switched for a document in no room, and says why', () => {
    show('unavailable', false, () => undefined);
    expect(toggle()!.disabled).toBe(true);
    expect(
      host.querySelector('[data-split-view-toggle]')!.getAttribute('title'),
    ).toBe('In no room.');
  });
});

describe('the two sides', () => {
  let log: string[];
  const Side = ({ name }: { name: string }) => {
    const self = useContext(CollaborationSelfContext);
    useEffect(() => {
      log.push(`${name} mounted`);
      return () => {
        log.push(`${name} unmounted`);
      };
    }, [name]);
    return <p data-side={name}>{String(self)}</p>;
  };
  let made: number;
  const show = (split: boolean) =>
    act(() =>
      root.render(
        <SplitView
          split={split}
          height="50vh"
          second={() => {
            made += 1;
            return <Side name="second" />;
          }}
        >
          <Side name="first" />
        </SplitView>,
      ),
    );

  beforeEach(() => {
    log = [];
    made = 0;
  });

  it('off, the second side is not made: nothing of it is mounted', () => {
    show(false);
    expect(made).toBe(0);
    expect(log).toEqual(['first mounted']);
    expect(host.querySelector('[data-side="second"]')).toBeNull();
    // The people of the room list the others only.
    expect(host.querySelector('[data-side="first"]')!.textContent).toBe(
      'false',
    );
  });

  it('on, both are mounted side by side, each scrolling on its own, each listing the local person', () => {
    show(true);
    const sides = Array.from(
      host.querySelectorAll<HTMLElement>('[data-split-view-side]'),
    );
    expect(sides.map(side => side.dataset.splitViewSide)).toEqual([
      'first',
      'second',
    ]);
    for (const side of sides) {
      expect(side.style.overflowY).toBe('auto');
      expect(side.style.height).toBe('50vh');
    }
    expect(
      (host.querySelector('[data-split-view]') as HTMLElement).style
        .gridTemplateColumns,
    ).toBe('minmax(0, 1fr) minmax(0, 1fr)');
    expect(
      Array.from(host.querySelectorAll('[data-side]')).map(
        side => side.textContent,
      ),
    ).toEqual(['true', 'true']);
  });

  it('splitting and closing never makes the first side again, and closing unmounts the second', () => {
    show(false);
    const first = host.querySelector('[data-side="first"]');
    show(true);
    show(false);
    show(true);
    show(false);
    expect(host.querySelector('[data-side="first"]')).toBe(first);
    expect(log).toEqual([
      'first mounted',
      'second mounted',
      'second unmounted',
      'second mounted',
      'second unmounted',
    ]);
    expect(host.querySelector('[data-side="second"]')).toBeNull();
  });
});
