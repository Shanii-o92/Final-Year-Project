import pkg from '../package.json';

/**
 * Single source of truth for the app version: package.json.
 * Bump it there on every release (and add a CHANGELOG.md entry);
 * the UI footer reads it from here automatically.
 */
export const APP_VERSION: string = pkg.version;
