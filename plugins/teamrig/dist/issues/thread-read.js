/**
 * A GitHub thread as a host read returns it (T3211): plain types only, so the host contract and the plugin API reach
 * them without the stale-write check's hashing, which needs node:crypto (issues/seen.ts).
 */
export {};
