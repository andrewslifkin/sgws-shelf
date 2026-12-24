const Svg = ({ size = 16, children, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
    {children}
  </svg>
);

export const Logo = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
    <rect x="1" y="1" width="18" height="18" rx="5" fill="#17171A" />
    <rect x="5" y="5" width="4" height="4" rx="1" fill="#FFFFFF" />
    <rect x="11" y="5" width="4" height="4" rx="1" fill="#FFFFFF" opacity="0.55" />
    <rect x="5" y="11" width="4" height="4" rx="1" fill="#FFFFFF" opacity="0.55" />
    <rect x="11" y="11" width="4" height="4" rx="1" fill="#FFFFFF" opacity="0.3" />
  </svg>
);

export const Grid = (p) => (
  <Svg {...p}>
    <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
    <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
    <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
    <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
  </Svg>
);
export const List = (p) => (
  <Svg {...p}>
    <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
  </Svg>
);
export const Clock = (p) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 5v3l2 1.5" />
  </Svg>
);
export const Star = ({ filled, ...p }) => (
  <Svg {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="M8 2.2l1.7 3.6 3.9.5-2.9 2.7.8 3.9L8 11l-3.5 1.9.8-3.9-2.9-2.7 3.9-.5z" />
  </Svg>
);
export const Folder = (p) => (
  <Svg {...p}>
    <path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
  </Svg>
);
export const Plus = (p) => (
  <Svg {...p} strokeWidth="1.6">
    <path d="M8 3v10M3 8h10" />
  </Svg>
);
export const Search = (p) => (
  <Svg {...p} strokeWidth="1.5">
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14" />
  </Svg>
);
export const ChevronDown = (p) => (
  <Svg {...p} strokeWidth="1.6">
    <path d="M4 6l4 4 4-4" />
  </Svg>
);
export const ChevronLeft = (p) => (
  <Svg {...p} strokeWidth="1.6">
    <path d="M10 3.5L5.5 8l4.5 4.5" />
  </Svg>
);
export const ChevronRight = (p) => (
  <Svg {...p} strokeWidth="1.6">
    <path d="M6 3.5L10.5 8 6 12.5" />
  </Svg>
);
export const External = (p) => (
  <Svg {...p} strokeWidth="1.6">
    <path d="M6 3h7v7M13 3L5 11" />
  </Svg>
);
export const PanelRight = (p) => (
  <Svg {...p}>
    <rect x="2" y="2.5" width="12" height="11" rx="2" />
    <path d="M10 2.5v11" />
  </Svg>
);

export const Copy = (p) => (
  <Svg {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M3.5 10.5h-.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" />
  </Svg>
);
export const Pencil = (p) => (
  <Svg {...p}>
    <path d="M10.5 3.2l2.3 2.3M2.8 13.2l.6-2.7 7.1-7.3 2.1 2.1-7.2 7.2-2.6.7z" />
  </Svg>
);
export const Reload = (p) => (
  <Svg {...p} strokeWidth="1.5">
    <path d="M13 8a5 5 0 1 1-1.5-3.6" />
    <path d="M13 2.5v3h-3" />
  </Svg>
);
export const Gear = (p) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="2" />
    <path d="M8 1.8v1.7M8 12.5v1.7M14.2 8h-1.7M3.5 8H1.8M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2M12.4 12.4l-1.2-1.2M4.8 4.8L3.6 3.6" />
  </Svg>
);
export const Spinner = ({ size = 14, ...p }) => (
  <svg className="spin" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" {...p}>
    <path d="M8 2a6 6 0 1 1-6 6" />
  </svg>
);
export const Alert = (p) => (
  <Svg {...p} strokeWidth="1.5">
    <circle cx="8" cy="8" r="6" />
    <path d="M8 4.8v3.6M8 10.8v.4" />
  </Svg>
);
export const Play = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M5 3v10l8.5-5z" fill="currentColor" />
  </svg>
);
export const Pause = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <rect x="4" y="3" width="3" height="10" rx="0.5" fill="currentColor" />
    <rect x="9" y="3" width="3" height="10" rx="0.5" fill="currentColor" />
  </svg>
);
export const Loop = (p) => (
  <Svg {...p} strokeWidth="1.5">
    <path d="M3 7V6a2 2 0 0 1 2-2h7.5M10.5 2l2 2-2 2" />
    <path d="M13 9v1a2 2 0 0 1-2 2H3.5M5.5 14l-2-2 2-2" />
  </Svg>
);
export const X = (p) => (
  <Svg {...p} strokeWidth="1.6">
    <path d="M4 4l8 8M12 4l-8 8" />
  </Svg>
);
