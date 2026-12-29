import type { ReactNode, SVGProps } from 'react';

const icon = (content: ReactNode) =>
  function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
        {content}
      </svg>
    );
  };

export const PlayIcon = icon(<path d="M8 5l11 7-11 7z" fill="currentColor" />);
export const PauseIcon = icon(
  <>
    <path d="M9 5v14M15 5v14" strokeWidth={2.6} />
  </>,
);
export const NextIcon = icon(
  <>
    <path d="M6 6l9 6-9 6z" fill="currentColor" />
    <path d="M18 6v12" />
  </>,
);
export const PreviousIcon = icon(
  <>
    <path d="M18 6l-9 6 9 6z" fill="currentColor" />
    <path d="M6 6v12" />
  </>,
);
export const FullscreenIcon = icon(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />);
export const ExitFullscreenIcon = icon(<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />);
export const CenterIcon = icon(
  <>
    <circle cx="12" cy="12" r="6.5" />
    <circle cx="12" cy="12" r="2" fill="currentColor" />
    <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
  </>,
);
export const MusicIcon = icon(
  <>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </>,
);
export const LockIcon = icon(
  <>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 018 0v4" />
  </>,
);
export const CheckIcon = icon(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const GlobeIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
  </>,
);
export const LeafIcon = icon(
  <>
    <path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14z" />
    <path d="M5 19c3-4 6-7 10-9" />
  </>,
);
export const JumpIcon = icon(<path d="M12 20V6M6 12l6-6 6 6M5 3h14" />);
export const CloseIcon = icon(<path d="M6 6l12 12M18 6L6 18" />);
export const ActionIcon = icon(<path d="M14.5 3H21v6.5L9.5 21 3 14.5zM5 17l2 2M10 8l6 6" />);
export const SpellIcon = icon(<path d="M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.8-2.7z" />);
export const OrderIcon = icon(<path d="M5 21V4M5 4h13l-3 4.5 3 4.5H5" />);
export const SummonIcon = icon(
  <>
    <circle cx="6.5" cy="10" r="2" />
    <circle cx="10.5" cy="5.5" r="2" />
    <circle cx="15.5" cy="5.8" r="2" />
    <circle cx="18.5" cy="11" r="2" />
    <path d="M12 11c-3 0-6 4.5-5.5 7 .4 2 3 1.8 5.5 1.8s5.1.2 5.5-1.8C18 15.5 15 11 12 11z" />
  </>,
);

/** Antlered emblem of the Druid. */
export function DruidEmblem(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
      <defs>
        <radialGradient id="emblem" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#466855" />
          <stop offset="100%" stopColor="#14231d" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="31" fill="url(#emblem)" stroke="#9a785a" strokeWidth="1.4" />
      <circle cx="32" cy="32" r="27" fill="none" stroke="#c5ac70" strokeOpacity="0.28" strokeWidth="0.8" />
      <g fill="none" stroke="#c5ac70" strokeWidth="2.4" strokeLinecap="round">
        <path d="M26 30c-3-5-10-6-12-14M19 21c-1-3-4-4-6-4M22 25c1-4 0-8-2-10M38 30c3-5 10-6 12-14M45 21c1-3 4-4 6-4M42 25c-1-4 0-8 2-10" />
      </g>
      <path d="M32 27c-8 0-11 7-10 13 1 7 6 14 10 14s9-7 10-14c1-6-2-13-10-13z" fill="#21372d" stroke="#c5ac70" strokeWidth="1.6" />
      <circle cx="28" cy="39" r="2" fill="#8fb8af" />
      <circle cx="36" cy="39" r="2" fill="#8fb8af" />
      <path d="M27 46c2 4 8 4 10 0" fill="none" stroke="#d8d1bd" strokeWidth="1.8" />
    </svg>
  );
}
