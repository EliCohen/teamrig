import { reviewPathMatcher } from "../push-guard/review-paths.js";
import { answerNamesHead, approvedTaskOf } from "../register/approval.js";
/** How a merge that may go ahead was cleared, as its log line says it. */
export function clearanceText(clearance) {
    switch (clearance.kind) {
        case 'self':
            return "the caller's own, a root team's lead";
        case 'approved':
            return `approved by ${clearance.by}`;
        case 'low-risk':
            return `low-risk, approved by ${clearance.by}, the answerer: ${clearance.paths} changed path(s), none sensitive`;
    }
}
/** How many sensitive paths a refusal names before it counts the rest. */
const NAMED_PATHS = 5;
/** A refused clearance, with why. */
export const refusedClearance = (reason) => ({ kind: 'refused', reason });
/**
 * The answerer's clearance of its own head, which no leader approved (owner order, T3448): alone, by its own
 * `--approved`, when the head touches no sensitive path and no file another session's open branch changes; else the
 * one session that must approve the head first, the security reviewer for a sensitive path or the session whose open
 * branch it overlaps, by an approval naming the head. Several such sessions, or a sensitive path in a team with no
 * other security reviewer, are the leaders' to approve: a task holds one answer at a time. `namesHead` tells whether
 * that approval names the head: a prefix for the ship tool's own branches, all 40 hex digits for `teamrig pr`, whose
 * outside author picks the commits (T4958 C1).
 */
export function answererClearance(standing, task, head, unapproved, change, namesHead = answerNamesHead) {
    const { caller, securityReviewer } = standing;
    const { sensitive, overlaps } = change;
    const sensitiveText = `the sensitive ${pathsText(sensitive)}`;
    if (overlaps.length > 1) {
        return refusedClearance(`${unapproved}; it touches files of several sessions' open branches (${overlaps.map(overlapText).join('; ')}), which the leaders approve`);
    }
    if (sensitive.length > 0 && (securityReviewer === undefined || securityReviewer === caller)) {
        return refusedClearance(`${unapproved}; it touches ${sensitiveText}, and the team has no other security reviewer to pass it first`);
    }
    const needs = [
        ...(sensitive.length > 0 && securityReviewer !== undefined ? [{ who: securityReviewer, why: sensitiveText }] : []),
        ...overlaps.map((overlap) => ({ who: overlap.owner, why: overlapText(overlap) })),
    ];
    const [first, ...rest] = needs;
    if (first === undefined) {
        return { kind: 'low-risk', by: caller, paths: change.paths };
    }
    if (rest.some((need) => need.who !== first.who)) {
        return refusedClearance(`${unapproved}; it touches ${needs.map((need) => need.why).join(' and ')}, which the leaders approve`);
    }
    const answered = approvedTaskOf([task], caller, [first.who]);
    if (answered !== undefined && namesHead(task, head)) {
        return { kind: 'approved', by: answered.by };
    }
    const why = needs.map((need) => need.why).join(' and ');
    return refusedClearance(`${task.id} touches ${why}: set it waiting approval:${first.who} and ask ${first.who} to approve it naming ${head} (a leader's approval of it clears it too)`);
}
/** Paths in a refusal: the first five, then a count of the rest. */
function pathsText(paths) {
    const more = paths.length > NAMED_PATHS ? ` and ${paths.length - NAMED_PATHS} more` : '';
    return `${paths.slice(0, NAMED_PATHS).join(', ')}${more}`;
}
function overlapText(overlap) {
    return `${pathsText(overlap.paths)}, which ${overlap.owner}'s open ${overlap.tasks.join(', ')} change${overlap.tasks.length > 1 ? '' : 's'}`;
}
/** The head's `paths` that `branches` change too, one entry per owner in branch order, its tasks and paths each once. */
export function overlapsOf(paths, branches) {
    const head = new Set(paths);
    const byOwner = new Map();
    for (const branch of branches) {
        const shared = branch.paths.filter((path) => head.has(path));
        if (shared.length === 0) {
            continue;
        }
        const entry = byOwner.get(branch.owner) ?? { tasks: new Set(), paths: new Set() };
        entry.tasks.add(branch.task);
        shared.forEach((path) => entry.paths.add(path));
        byOwner.set(branch.owner, entry);
    }
    return [...byOwner].map(([owner, entry]) => ({ owner, tasks: [...entry.tasks], paths: [...entry.paths] }));
}
/**
 * The sensitive paths among `paths` (T3448, security verdict): each that matches no low-risk glob, or matches a sensitive
 * one, read as the review gate reads its entries (`reviewPathMatcher`). An allow list, so a path nobody listed is
 * sensitive; the sensitive globs carve out of it what no team's low-risk folder may clear.
 */
export function sensitivePathsOf(paths, globs) {
    const lowRisk = globs.lowRisk.map(reviewPathMatcher);
    const sensitive = globs.sensitive.map(reviewPathMatcher);
    return paths.filter((path) => !lowRisk.some((matches) => matches(path)) || sensitive.some((matches) => matches(path)));
}
