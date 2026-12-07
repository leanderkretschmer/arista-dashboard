import React from 'react';

// Eigene Outline-Icons, 24er Raster, 1,5 px Strich (Stil wie UniFi, keine Ubiquiti-Assets).
const P = {
  logo: <><rect x="3" y="7" width="18" height="10" rx="2.5" /><path d="M7 12h.01M10 12h.01M13 12h.01M16.5 10.5v3" /></>,
  ports: <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10v4M10.5 10v4M14 10v4M17 10v4" /></>,
  vlan: <><path d="M4 7h16M4 12h16M4 17h16" /><circle cx="8" cy="7" r="1.6" fill="currentColor" /><circle cx="15" cy="12" r="1.6" fill="currentColor" /><circle cx="11" cy="17" r="1.6" fill="currentColor" /></>,
  clients: <><rect x="3" y="4.5" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16.5V20" /></>,
  topology: <><circle cx="12" cy="5.5" r="2.2" /><circle cx="5.5" cy="18" r="2.2" /><circle cx="18.5" cy="18" r="2.2" /><path d="M12 7.7v4.3M12 12l-5.3 4.2M12 12l5.3 4.2" /></>,
  system: <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M10 10h4v4h-4zM9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3" /></>,
  logs: <><path d="M6 3.5h8.5L19 8v12.5H6z" /><path d="M14 3.5V8h5M9 12h7M9 15.5h7" /></>,
  history: <><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4v4h4M12 8v4.5l3 1.8" /></>,
  save: <><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v4.5h7V4M8 20v-6h8v6" /></>,
  refresh: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4.2h-4.2" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  moon: <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" />,
  auto: <><circle cx="12" cy="12" r="8" /><path d="M12 4v16" /><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" /></>,
  logout: <><path d="M14 4h4.5a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
  up: <path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" />,
  lag: <><path d="M4 7h5l4 5-4 5H4M13 12h7" /><circle cx="4" cy="7" r="1.2" fill="currentColor" /><circle cx="4" cy="17" r="1.2" fill="currentColor" /><circle cx="20" cy="12" r="1.2" fill="currentColor" /></>,
  chevUp: <path d="m6 14.5 6-6 6 6" />,
  collapse: <path d="M19 12H8M12 7l-5 5 5 5M4 5v14" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5l1.6 2.3 2.8-.4.9 2.7 2.5 1.3-1 2.6 1 2.6-2.5 1.3-.9 2.7-2.8-.4L12 20.5l-1.6-2.3-2.8.4-.9-2.7-2.5-1.3 1-2.6-1-2.6 2.5-1.3.9-2.7 2.8.4Z" /></>,
  chart: <><path d="M4 20h16" /><rect x="6" y="11" width="3" height="6" rx=".5" /><rect x="10.5" y="6" width="3" height="11" rx=".5" /><rect x="15" y="9" width="3" height="8" rx=".5" /></>,
  binoc: <><circle cx="7" cy="15" r="3.5" /><circle cx="17" cy="15" r="3.5" /><path d="M10.5 15h3M5 12l1.5-6h3l1 9M19 12l-1.5-6h-3l-1 9" /></>,
  warn: <><path d="M12 4 2.8 19.5h18.4Z" /><path d="M12 10v4.5M12 17.2v.1" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.8v.1" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
};

export function Icon({ name, size = 20, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}
