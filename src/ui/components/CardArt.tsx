/** Bespoke procedural inline SVG illustrations for the 5 playable Druid cards (Ancient Wonder palette, zero external URLs). */
import type { SVGProps } from 'react';

interface CardArtProps extends SVGProps<SVGSVGElement> {
  visual: string;
}

export function CardArt({ visual, className = 'card-art', ...rest }: CardArtProps) {
  switch (visual) {
    case 'rootGuardian':
      return (
        <svg viewBox="0 0 80 56" className={className} aria-hidden="true" {...rest}>
          <defs>
            <radialGradient id="rg-glow" cx="50%" cy="54%" r="48%">
              <stop offset="0%" stopColor="#72d9be" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#1b2a24" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="rg-bark" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6b5239" />
              <stop offset="100%" stopColor="#35281c" />
            </linearGradient>
          </defs>
          <rect width="80" height="56" rx="4" fill="#18241e" />
          <ellipse cx="40" cy="30" rx="34" ry="26" fill="url(#rg-glow)" />
          <path d="M18 48 Q26 42 29 33 M62 48 Q54 42 51 33 M28 50 Q33 44 35 38 M52 50 Q47 44 45 38" stroke="#473624" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M24 22 L32 14 H48 L56 22 L52 38 L40 43 L28 38 Z" fill="url(#rg-bark)" stroke="#c8a85e" strokeWidth="1.2" />
          <path d="M33 14 Q40 6 47 14" fill="#3a2d20" stroke="#a68a4d" strokeWidth="1" />
          <path d="M30 22 Q36 28 40 27 Q44 28 50 22 M32 34 Q40 31 48 34" stroke="#dfbe6e" strokeWidth="1" fill="none" opacity="0.85" />
          <polygon points="40,21 46,29 40,37 34,29" fill="#6ad8be" stroke="#e4cb86" strokeWidth="1.1" />
          <circle cx="37" cy="12" r="1.4" fill="#7be5cc" />
          <circle cx="43" cy="12" r="1.4" fill="#7be5cc" />
          <path d="M24 21 Q20 15 26 12 M56 21 Q60 15 54 12" stroke="#537846" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </svg>
      );

    case 'entanglingRoots':
      return (
        <svg viewBox="0 0 80 56" className={className} aria-hidden="true" {...rest}>
          <defs>
            <radialGradient id="er-glow" cx="50%" cy="62%" r="48%">
              <stop offset="0%" stopColor="#69cfb3" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#172420" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="80" height="56" rx="4" fill="#16231f" />
          <ellipse cx="40" cy="36" rx="34" ry="22" fill="url(#er-glow)" />
          <ellipse cx="40" cy="45" rx="22" ry="6" fill="none" stroke="#6cc9ae" strokeWidth="1.3" opacity="0.7" />
          <path d="M22 46 Q18 28 31 21 Q40 16 40 8" stroke="#6c5137" strokeWidth="4.2" strokeLinecap="round" fill="none" />
          <path d="M58 46 Q62 28 49 21 Q40 16 40 10" stroke="#5c442e" strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M27 48 Q30 34 49 30 Q58 28 54 16" stroke="#7c5d3e" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          <path d="M52 48 Q48 34 31 29 Q24 27 28 15" stroke="#5a432d" strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M22 46 Q18 28 31 21 M58 46 Q62 28 49 21" stroke="#72d8bd" strokeWidth="1" strokeLinecap="round" fill="none" opacity="0.85" />
          <circle cx="31" cy="21" r="1.8" fill="#8ae8ce" />
          <circle cx="49" cy="21" r="1.8" fill="#8ae8ce" />
          <circle cx="40" cy="12" r="2" fill="#e2c373" />
        </svg>
      );

    case 'seedOfLife':
      return (
        <svg viewBox="0 0 80 56" className={className} aria-hidden="true" {...rest}>
          <defs>
            <radialGradient id="sl-glow" cx="50%" cy="52%" r="45%">
              <stop offset="0%" stopColor="#8ce4bf" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#18271f" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="80" height="56" rx="4" fill="#17261d" />
          <ellipse cx="40" cy="31" rx="30" ry="24" fill="url(#sl-glow)" />
          <ellipse cx="40" cy="43" rx="20" ry="5" fill="none" stroke="#c8ab61" strokeWidth="1.2" opacity="0.7" />
          <path d="M40 42 Q30 43 22 48 M40 42 Q50 43 58 48 M40 42 Q35 46 31 50 M40 42 Q45 46 49 50" stroke="#624b33" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M40 41 Q40 28 40 21" stroke="#4f8b55" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M40 31 Q26 27 24 16 Q35 16 40 31 Z" fill="#63b579" stroke="#9be4be" strokeWidth="0.9" />
          <path d="M40 31 Q54 27 56 16 Q45 16 40 31 Z" fill="#4f9e6b" stroke="#9be4be" strokeWidth="0.9" />
          <ellipse cx="40" cy="18" rx="6.5" ry="9" fill="#7be0be" stroke="#e4c773" strokeWidth="1.3" />
          <ellipse cx="40" cy="16" rx="2.5" ry="4" fill="#d9faec" opacity="0.85" />
          <circle cx="24" cy="33" r="1.4" fill="#e6ca7a" />
          <circle cx="56" cy="32" r="1.3" fill="#8ce8c4" />
        </svg>
      );

    case 'sporeCloud':
      return (
        <svg viewBox="0 0 80 56" className={className} aria-hidden="true" {...rest}>
          <defs>
            <radialGradient id="sc-mist" cx="50%" cy="54%" r="48%">
              <stop offset="0%" stopColor="#8ce4c4" stopOpacity="0.52" />
              <stop offset="55%" stopColor="#3c967a" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#14221d" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="80" height="56" rx="4" fill="#14221d" />
          <ellipse cx="40" cy="32" rx="34" ry="22" fill="url(#sc-mist)" />
          <ellipse cx="40" cy="43" rx="25" ry="6.5" fill="none" stroke="#6ecfb0" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.8" />
          <circle cx="30" cy="31" r="10" fill="#4da688" opacity="0.34" />
          <circle cx="46" cy="28" r="12" fill="#63bf9e" opacity="0.3" />
          <circle cx="39" cy="36" r="11" fill="#3a896e" opacity="0.34" />
          <circle cx="27" cy="21" r="2.2" fill="#a2ecd0" />
          <circle cx="42" cy="14" r="2.5" fill="#d9f5e8" />
          <circle cx="54" cy="20" r="1.8" fill="#88dec0" />
          <circle cx="35" cy="27" r="1.6" fill="#c7f5e2" />
          <circle cx="49" cy="31" r="2.1" fill="#7fd7b6" />
          <circle cx="22" cy="34" r="1.4" fill="#9ee5ca" />
          <circle cx="58" cy="35" r="1.5" fill="#a6ecd2" />
        </svg>
      );

    case 'breathOfTheGrove':
    default:
      return (
        <svg viewBox="0 0 80 56" className={className} aria-hidden="true" {...rest}>
          <defs>
            <radialGradient id="bg-glow" cx="50%" cy="50%" r="48%">
              <stop offset="0%" stopColor="#e8cc7e" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#66cdb2" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#16241f" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="80" height="56" rx="4" fill="#16241f" />
          <ellipse cx="40" cy="28" rx="34" ry="25" fill="url(#bg-glow)" />
          <ellipse cx="40" cy="32" rx="22" ry="12" fill="none" stroke="#e4c36d" strokeWidth="1.4" opacity="0.72" />
          <ellipse cx="40" cy="32" rx="14" ry="7.5" fill="none" stroke="#7de0c2" strokeWidth="1.2" opacity="0.85" />
          <path d="M18 35 Q28 18 42 22 Q54 26 62 14" stroke="#85e2c4" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity="0.88" />
          <path d="M22 42 Q34 32 46 36 Q55 39 62 28" stroke="#e6c873" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.82" />
          <path d="M40 16 L43 24 L51 27 L43 30 L40 38 L37 30 L29 27 L37 24 Z" fill="#f0da96" stroke="#75d8bc" strokeWidth="1" />
          <circle cx="24" cy="22" r="1.6" fill="#92e8ce" />
          <circle cx="56" cy="18" r="1.6" fill="#e8cd82" />
        </svg>
      );
  }
}
