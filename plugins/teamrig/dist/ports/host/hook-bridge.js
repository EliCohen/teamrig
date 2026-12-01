/**
 * The moments of a session a host may call teamrig at, under teamrig's own names. A host maps each of its hook
 * events to one of them, and one it has no name for reaches the core as `other`.
 */
export const HOOK_EVENTS = [
    'session-start',
    'session-end',
    'prompt',
    'tool-start',
    'permission-prompt',
    'tool-end',
    'tool-failed',
    'stop',
    'stop-failed',
    'helper-start',
    'helper-stop',
    'compact-start',
    'compact-end',
    'form-start',
    'form-end',
];
export function isHookEventName(value) {
    return HOOK_EVENTS.some((name) => name === value);
}
/**
 * Why a session started, under teamrig's own names, so no host's word reaches the core: `new` a fresh session,
 * `resumed` one reopened from its transcript, `cleared` one whose context the human wiped, `compacted` one the host
 * restarted on a summary of its context, `forked` a new session branched from another's transcript.
 */
export const START_KINDS = ['new', 'resumed', 'cleared', 'compacted', 'forked'];
/** The refusal in a verdict; undefined for an allow, a rewrite and no verdict. */
export function refusalOf(verdict) {
    return verdict?.kind === 'deny' || verdict?.kind === 'block' ? verdict : undefined;
}
