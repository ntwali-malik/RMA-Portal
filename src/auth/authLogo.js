const publicBase = process.env.PUBLIC_URL || '';

/** RMA logo from `public/rma.png` */
export const AUTH_LOGO_SRC = `${publicBase}/rma.png`;

/** Alias kept for older auth page references */
export const AUTH_LOGO_LIGHT_SRC = AUTH_LOGO_SRC;

export const AUTH_LOGO_WIDTH = 1536;
export const AUTH_LOGO_HEIGHT = 1024;

/** Full RMA logo with a white edge so it stays readable on the dark sidebar. */
export const SIDEBAR_LOGO_SRC = `${publicBase}/rma-sidebar.png`;
export const SIDEBAR_LOGO_WIDTH = 576;
export const SIDEBAR_LOGO_HEIGHT = 447;
