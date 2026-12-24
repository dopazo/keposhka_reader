/**
 * Link shown in the footer to support the project. `null` hides it. It is the only external link of the site (no
 * request is made to it: it is a plain link the user may click).
 */
export const supportUrl: string | null = null;

/** Commit this build comes from (set in vite.config.ts). */
declare const __BUILD__: string;
export const buildId = __BUILD__;
