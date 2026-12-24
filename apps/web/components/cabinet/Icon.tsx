import type { SVGProps } from 'react';

/**
 * Иконки макета: тот же набор путей, что в макете, чтобы контур и толщина
 * штриха совпадали. Размер задаётся классом `.icon` из style.css.
 */
export const ICON_PATHS = {
  print: 'M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6zM17 11h1',
  building: 'M4 21V3h11v18M15 9h5v12M2 21h20M8 7h3M8 11h3M8 15h3',
  settings: 'M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z',
  back: 'M20 12H4m7-7-7 7 7 7',
  right: 'm9 6 6 6-6 6',
  close: 'M5 5l14 14M5 19 19 5',
  play: 'M6 4v16l13-8z',
  pause: 'M7 5v14M17 5v14',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  truck:
    'M3 17V5h12v12H9m6-9h3l4 5v4h-2M9 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm11 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  document: 'M5 2h9l5 5v15H5ZM14 2v6h5M9 12h6M9 16h4',
  list: 'M7 4H4v17h16V4h-3M9 2h6v4H9zM8 11h8M8 16h5',
  card: 'M3 5h18v14H3zM3 10h18M7 15h3',
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eye: 'M2 12Q12 -3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  check: 'm4 12 5 5L20 6',
  chat: 'M3 4h18v13H9l-6 4zM7 9h10m-10 4h6',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 5l9 5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  bell: 'M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 20a2 2 0 0 0 4 0',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function Icon({ name, ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** Логотип из макета (шапка и favicon). */
export function Logo() {
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
    >
      <path d="M4 30V13L20 4l16 9v17L20 38M5 13l15 9 15-9M20 22v16M12 9l16 9v9" />
    </svg>
  );
}
