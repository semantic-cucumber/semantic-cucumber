declare const __SEMANTIC_CUCUMBER_VERSION__: string | undefined;
declare const __SEMANTIC_CUCUMBER_BUILD__: string | undefined;

/** The version of this library, written in by the build; from the sources (tests), a development one. */
export const LIBRARY_VERSION: string = typeof __SEMANTIC_CUCUMBER_VERSION__ === 'string' ? __SEMANTIC_CUCUMBER_VERSION__ : '0.0.0-development';

/**
 * What tells one build from another: the version, and a digest of the sources it was built from — between two
 * releases, a development build changes what it renders without changing its version.
 */
export const LIBRARY_BUILD: string = typeof __SEMANTIC_CUCUMBER_BUILD__ === 'string' ? __SEMANTIC_CUCUMBER_BUILD__ : LIBRARY_VERSION;
