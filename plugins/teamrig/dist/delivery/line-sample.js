import { isRecord } from "../core/guards.js";
import { takesShipSlot } from "./process-request.js";
import { WAIT_CAUSES } from "./wait-cause.js";
/** The sample file's format; a reader skips a line of another format. */
export const LINE_SAMPLE_FORMAT = 1;
/** The cause counted for a waiter whose ticket names none. */
export const UNKNOWN_CAUSE = 'unknown';
/** The sample of `look` taken at `now` (epoch ms) against `caps`. */
export function lineSampleOf(look, caps, now) {
    const lock = look.state.kind === 'held' || look.state.kind === 'unknown';
    const heavyShares = look.shares.filter((share) => share.heavy === true).length;
    const causes = {};
    for (const waiter of look.line) {
        const cause = waiter.waitingOn?.reason ?? UNKNOWN_CAUSE;
        causes[cause] = (causes[cause] ?? 0) + 1;
    }
    const first = look.line[0];
    return {
        v: LINE_SAMPLE_FORMAT,
        at: new Date(now).toISOString(),
        running: {
            lock,
            heavy: heavyShares + (lock ? 1 : 0),
            small: look.shares.length - heavyShares,
            ship: look.shares.filter((share) => takesShipSlot(share.request?.kind)).length,
        },
        caps,
        waiting: look.line.length,
        causes,
        ...(first === undefined ? {} : { front: frontOf(first) }),
    };
}
function frontOf(waiter) {
    const { request, waitingOn } = waiter;
    return {
        id: waiter.id,
        session: waiter.session,
        purpose: waiter.purpose,
        ...(request === undefined ? {} : { heavy: request.heavy, exclusive: request.exclusive }),
        ship: takesShipSlot(request?.kind),
        ...(waitingOn === undefined ? {} : { reason: waitingOn.reason, since: waitingOn.since }),
    };
}
function isCount(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}
function isCause(value) {
    return value === UNKNOWN_CAUSE || WAIT_CAUSES.some((cause) => cause === value);
}
function isRunning(value) {
    return isRecord(value) && typeof value['lock'] === 'boolean' && isCount(value['heavy']) && isCount(value['small']) && isCount(value['ship']);
}
function isCaps(value) {
    return isRecord(value) && isCount(value['heavy']) && isCount(value['small']);
}
function isCauses(value) {
    return isRecord(value) && Object.entries(value).every(([cause, count]) => isCause(cause) && isCount(count));
}
function isFront(value) {
    if (!isRecord(value)) {
        return false;
    }
    const { id, session, purpose, heavy, exclusive, ship, reason, since } = value;
    return (typeof id === 'string' &&
        typeof session === 'string' &&
        typeof purpose === 'string' &&
        (heavy === undefined || typeof heavy === 'boolean') &&
        (exclusive === undefined || typeof exclusive === 'boolean') &&
        typeof ship === 'boolean' &&
        (reason === undefined || (typeof reason === 'string' && WAIT_CAUSES.some((cause) => cause === reason))) &&
        (since === undefined || (typeof since === 'string' && !Number.isNaN(Date.parse(since)))));
}
/** A sample as its file stores it; a line of another format, or a damaged one, is none. */
export function isLineSample(value) {
    if (!isRecord(value)) {
        return false;
    }
    const { v, at, running, caps, waiting, causes, front } = value;
    return (v === LINE_SAMPLE_FORMAT &&
        typeof at === 'string' &&
        !Number.isNaN(Date.parse(at)) &&
        isRunning(running) &&
        isCaps(caps) &&
        isCount(waiting) &&
        isCauses(causes) &&
        (front === undefined || isFront(front)));
}
