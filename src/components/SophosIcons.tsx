import React from "react";

type SophosIconProps = React.SVGProps<SVGSVGElement>;

const sharedProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const SophosMark: React.FC<SophosIconProps> = (props) => (
  <svg {...sharedProps} strokeWidth={2.3} {...props}>
    <path d="M4 5.5 8.2 8.3M20 5.5l-4.2 2.8M11 17.6l1 1.4 1-1.4" />
    <circle cx="8" cy="12.4" r="3.3" />
    <circle cx="16" cy="12.4" r="3.3" />
  </svg>
);

export const SophosTodayIcon: React.FC<SophosIconProps> = (props) => (
  <svg {...sharedProps} {...props}>
    <path d="M4 15.25h16" />
    <path d="M6.2 15.25a5.8 5.8 0 0 1 11.6 0" />
    <path d="M12 4.25v2.1M5.9 7.05l1.5 1.5M18.1 7.05l-1.5 1.5" />
    <path d="M6.5 19.25h11" />
  </svg>
);

export const SophosMoneyIcon: React.FC<SophosIconProps> = (props) => (
  <svg {...sharedProps} {...props}>
    <path d="M4.25 7.25h12.5a3 3 0 0 1 3 3v7.5H6.25a2 2 0 0 1-2-2V7.25Z" />
    <path d="M6.25 7.25v-1a2 2 0 0 1 2-2h8.25" />
    <path d="M15.25 11h4.5v3.75h-4.5a1.875 1.875 0 0 1 0-3.75Z" />
    <circle cx="15.35" cy="12.88" r=".55" fill="currentColor" stroke="none" />
  </svg>
);

export const SophosTasksIcon: React.FC<SophosIconProps> = (props) => (
  <svg {...sharedProps} {...props}>
    <path d="m4.25 6.8 1.25 1.25 2.2-2.4M10.25 7h9.5" />
    <path d="m4.25 12.05 1.25 1.25 2.2-2.4M10.25 12.25h7.25" />
    <path d="m4.25 17.3 1.25 1.25 2.2-2.4M10.25 17.5h9.5" />
  </svg>
);

export const SophosInsightsIcon: React.FC<SophosIconProps> = (props) => (
  <svg {...sharedProps} {...props}>
    <path d="M5 19.5v-5.25M10 19.5V9M15 19.5V12M20 19.5V5.25" />
    <circle cx="5" cy="11.25" r="1" fill="currentColor" stroke="none" />
    <circle cx="10" cy="6" r="1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="9" r="1" fill="currentColor" stroke="none" />
    <circle cx="20" cy="2.25" r="1" fill="currentColor" stroke="none" />
  </svg>
);
