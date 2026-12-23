import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 18, ...rest }: P) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...rest,
  };
}

export const TreeIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="5" r="2" /><circle cx="5" cy="19" r="2" /><circle cx="19" cy="19" r="2" /><path d="M12 7v5M5 17v-5h14v5" /></svg>
);
export const PeopleIcon = (p: P) => (
  <svg {...base(p)}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14.5c2.3 0 4 1.5 4.5 4" /></svg>
);
export const PhotoIcon = (p: P) => (
  <svg {...base(p)}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></svg>
);
export const TransferIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 3v12M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></svg>
);
export const SettingsIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></svg>
);
export const SearchIcon = (p: P) => (
  <svg {...base(p)}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
);
export const PlusIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
);
export const MinusIcon = (p: P) => (
  <svg {...base(p)}><path d="M5 12h14" /></svg>
);
export const FitIcon = (p: P) => (
  <svg {...base(p)}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
);
export const CloseIcon = (p: P) => (
  <svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
/** A bird on a branch: the app's mark. Coloured, so it takes no stroke from the text around it. */
export const LogoMark = ({ size = 38 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
    <rect width="64" height="64" rx="19" fill="#ffc93c" />
    <path d="M6 51C24 45 42 45 58 50" stroke="#8a5a3b" strokeWidth="6" strokeLinecap="round" fill="none" />
    <path d="M52 47C50 39 54 33 61 31C63 39 60 45 52 47Z" fill="#157a4b" />
    <path d="M18 36C10 36 5 39 3 43C9 48 17 47 22 44Z" fill="#c9462f" />
    <path d="M32 11C45 11 50 23 50 33C50 43 42 48 32 48C22 48 14 43 14 33C14 23 19 11 32 11Z" fill="#f0603f" />
    <path d="M35 30C45 30 47 37 43 42C39 47 30 47 26 42C22 37 26 30 35 30Z" fill="#ffe3b8" />
    <circle cx="29" cy="24" r="4.6" fill="#fff" />
    <circle cx="41" cy="24" r="4.6" fill="#fff" />
    <circle cx="30" cy="24.3" r="2.7" fill="#1b2433" />
    <circle cx="42" cy="24.3" r="2.7" fill="#1b2433" />
    <path d="M31 30C33 27 38 27 41 31C41 34 32 35 31 30Z" fill="#ffc93c" stroke="#e2a10f" strokeWidth="1" />
  </svg>
);
export const PlayIcon = (p: P) => (
  <svg {...base(p)}><rect x="4" y="4" width="16" height="16" rx="4.5" /><path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" strokeWidth="3.2" /></svg>
);
export const PathIcon = (p: P) => (
  <svg {...base(p)}><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="5" r="2.5" /><path d="M7.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7.5" /></svg>
);
export const SoundIcon = ({ on, ...p }: P & { on: boolean }) => (
  <svg {...base(p)}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" />{on ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /> : <path d="M16 10l5 5M21 10l-5 5" />}</svg>
);
export const SunMoonIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="4" /><path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1 1M17.4 17.4l1 1M5.6 18.4l1-1M17.4 6.6l1-1" /></svg>
);
export const CrownIcon = (p: P) => (
  <svg {...base(p)}><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" /></svg>
);
export const BellIcon = (p: P) => (
  <svg {...base(p)}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" /></svg>
);
