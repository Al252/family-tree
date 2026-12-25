import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 18, ...rest }: P) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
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
export const PathIcon = (p: P) => (
  <svg {...base(p)}><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="5" r="2.5" /><path d="M7.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7.5" /></svg>
);
export const TimeIcon = (p: P) => (
  <svg {...base(p)}><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4" /><path d="M3.5 4v4.4h4.4M12 7.5V12l3 2" /></svg>
);
export const CalendarIcon = (p: P) => (
  <svg {...base(p)}><rect x="3.5" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 2.800v4M16 2.800v4" /></svg>
);
export const FocusIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></svg>
);
export const EditIcon = (p: P) => (
  <svg {...base(p)}><path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.500 19 4 20zM14.500 6l3.500 3.500" /></svg>
);
export const PersonIcon = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="8" r="4" /><path d="M4.500 20.500c.9-4 3.900-6 7.500-6s6.600 2 7.500 6" /></svg>
);
export const ChevronIcon = (p: P) => (
  <svg {...base(p)}><path d="m9 5 7 7-7 7" /></svg>
);
export const RunIcon = (p: P) => (
  <svg {...base(p)}><path d="M8 5.200v13.600a.6.6 0 0 0 .9.500l10.800-6.800a.6.6 0 0 0 0-1L8.900 4.700a.6.6 0 0 0-.9.500z" fill="currentColor" /></svg>
);
export const PauseIcon = (p: P) => (
  <svg {...base(p)}><path d="M8.500 5.500v13M15.500 5.500v13" strokeWidth="3.400" /></svg>
);
export const CrownIcon = (p: P) => (
  <svg {...base(p)}><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" /></svg>
);
export const BellIcon = (p: P) => (
  <svg {...base(p)}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" /></svg>
);
export const PaletteIcon = (p: P) => (
  <svg {...base(p)}>
    <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.9 0-1.3-1-1.6-1-2.7 0-.9.7-1.5 1.7-1.5h2.1c2.2 0 3.7-1.5 3.7-3.7 0-4-3.8-7.2-8.5-7.2Z" />
    <path d="M7.7 12h.01M9.6 8.2h.01M14.2 7.7h.01" strokeWidth={2.6} />
  </svg>
);
export const BoardIcon = (p: P) => (
  <svg {...base(p)}><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M7.5 8.700h9M7.500 12.300h5.500" /></svg>
);
export const HeartIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 20.300S3.500 15.400 3.500 9.300A4.600 4.600 0 0 1 12 6.900a4.600 4.600 0 0 1 8.500 2.400c0 6.100-8.500 11-8.500 11Z" /></svg>
);
export const MoreIcon = (p: P) => (
  <svg {...base(p)}><path d="M5.500 12h.01M12 12h.01M18.500 12h.01" strokeWidth={2.800} /></svg>
);
export const PinIcon = (p: P) => (
  <svg {...base(p)}><path d="M9 3.500h6M10 3.500v6l-3.500 4.500h11L14 9.500v-6M12 14v6.500" /></svg>
);
export const SendIcon = (p: P) => (
  <svg {...base(p)}><path d="M12 19V5M5.500 11.500 12 5l6.500 6.500" /></svg>
);
export const MegaphoneIcon = (p: P) => (
  <svg {...base(p)}><path d="M4 10v4a1 1 0 0 0 1 1h3l9 4.500v-15L8 9H5a1 1 0 0 0-1 1ZM8 15l1.500 5h2.500l-1.300-4M20 10v4" /></svg>
);
