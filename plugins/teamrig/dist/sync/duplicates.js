import { issueDoc, mirroredIssues, similarIssues } from "../issues/similar.js";
import { isIssueRef } from "../register/model.js";
/** How many new issues the watcher's line names; the rest are counted. */
export const NAMED_FINDS = 5;
/**
 * The candidates of each new issue in `added` whose ref is an issue's (a pull request's task is not one), scored
 * against the issues `tasks` mirror, open or closed within `closedDays` of `now`, at or above `threshold`. A new issue
 * whose task is not in `tasks` is skipped: there is no text to score.
 */
export function duplicateFinds(added, tasks, now, closedDays, threshold) {
    const issues = added.filter((issue) => isIssueRef(issue.ref));
    if (issues.length === 0) {
        return [];
    }
    const corpus = mirroredIssues(tasks, now, closedDays);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const idOf = new Map(tasks.flatMap((task) => (task.ref === null ? [] : [[task.ref, task.id]])));
    return issues.flatMap((issue) => {
        const task = byId.get(issue.id);
        if (task === undefined) {
            return [];
        }
        const matches = similarIssues(issueDoc(issue.ref, task), corpus, threshold);
        return [{ issue, candidates: matches.map((match) => ({ ref: match.ref, id: idOf.get(match.ref), score: match.score })) }];
    });
}
/** The run's output line for one new issue: its candidates, or none. Titles are outside input, so only refs are named. */
export function duplicateRunLine(find, threshold) {
    return `DUPLICATES ${find.issue.id} ${find.issue.ref}: ${candidatesText(find.candidates)} at or above ${threshold} (github.similarThreshold)`;
}
/**
 * The watcher's inbox line naming the new issues that have candidates, at most NAMED_FINDS of them and then how many
 * more; undefined when none has, so a run of distinct issues posts nothing.
 */
export function duplicateLine(finds, threshold) {
    const found = finds.filter((find) => find.candidates.length > 0);
    if (found.length === 0) {
        return undefined;
    }
    const named = found.slice(0, NAMED_FINDS).map((find) => `${find.issue.id} ${find.issue.ref} may duplicate ${candidatesText(find.candidates)}`);
    const more = found.length - named.length;
    return `GitHub sync: ${found.length} new issue(s) like mirrored ones at or above ${threshold} (github.similarThreshold): ${named.join('; ')}${more > 0 ? `; and ${more} more` : ''}. Judge each with teamrig issue similar <owner/name#n>`;
}
function candidatesText(candidates) {
    return candidates.length === 0 ? 'none' : candidates.map((candidate) => `${candidate.ref} ${candidate.id ?? '-'} ${candidate.score.toFixed(2)}`).join(', ');
}
