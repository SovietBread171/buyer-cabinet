import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function CheckIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" {...base} {...props}>
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" {...base} {...props}>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 6.5V10l2.5 1.5" />
    </svg>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <path d="M10 3.5v8.5m0 0l-3-3m3 3l3-3M4 15.5h12" />
    </svg>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <path d="M10 3.5l7 12.5H3l7-12.5z" />
      <path d="M10 8.5v3.5M10 14.2v.3" />
    </svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 9v4.5M10 6.6v.3" />
    </svg>
  );
}

export function WalletIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <rect x="3" y="5.5" width="14" height="9.5" rx="2" />
      <path d="M3 9h14M13.5 12.2h1" />
    </svg>
  );
}

export function TurnIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" {...base} {...props}>
      <path d="M4 3v4.5a2.5 2.5 0 002.5 2.5H12m0 0l-2.2-2.2M12 9.5l-2.2 2.2" />
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" {...base} {...props}>
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13.2 13.2L17 17" />
    </svg>
  );
}

export function ChevronIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <path d="M6 8l4 4 4-4" />
    </svg>
  );
}

export function SlidersIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <path d="M3.5 7h13M3.5 13h13" />
      <circle cx="8" cy="7" r="2" />
      <circle cx="13" cy="13" r="2" />
    </svg>
  );
}

export function BuildingIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" {...base} {...props}>
      <path d="M4 16.5V4.5h7v12M11 8.5h5v8M2.5 16.5h15" />
      <path d="M6.5 7.5h2M6.5 10.5h2M6.5 13.5h2M13 11.5h1M13 14h1" />
    </svg>
  );
}
