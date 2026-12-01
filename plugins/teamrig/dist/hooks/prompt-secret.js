import { KIT_NAME } from "../core/home.js";
function counted(count, noun) {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
function outcomeNote(outcome, host) {
    switch (outcome.kind) {
        case 'cleaned':
            return outcome.lines + outcome.pastes === 0
                ? undefined
                : `Removed from ${host}'s prompt history: ${counted(outcome.lines, 'line')} and ${counted(outcome.pastes, 'pasted text')} that held it.`;
        case 'retry':
            return `Cleaning it out of ${host}'s prompt history failed; your next prompt tries again.`;
        case 'failed':
            return `Cleaning it out of ${host}'s prompt history failed: an earlier prompt that held it may stay in that history.`;
        case 'unknown':
            return `${KIT_NAME} does not know where this host keeps a prompt history, so it cleaned none.`;
    }
}
/**
 * Why the prompt was stopped: the shapes `found` names, never a value, what to send instead and the clean's outcome.
 * `host` is the name of the AI CLI the person types in (`hostNameOf`): the text names that one, on every host (T5812).
 */
export function promptSecretReason(found, outcome, host) {
    const shapes = [...new Set(found.map(({ description }) => description))].join(', ');
    const note = outcomeNote(outcome, host);
    const reason = `${KIT_NAME} stopped this prompt before ${host} read it: it looks like it holds a secret (${shapes}). Send its name or the file it is kept in instead; the value counts as leaked: rotate it.`;
    return note === undefined ? reason : `${reason} ${note}`;
}
