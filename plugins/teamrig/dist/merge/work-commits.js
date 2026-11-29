export const named = (commit) => `${commit.sha.slice(0, 9)} "${commit.subject}"`;
/**
 * The leading run of `approved`'s work commits whose patch one of `main`'s work commits carries (T3343): a branch
 * stacked on a parent branch that rebase-merged first carries the parent's work under its old shas, which main holds
 * under new ones. Its approval covers only the commits after the run. Empty when no commit leads with a landed patch,
 * and when every one is landed, which leaves no work of the branch's own to approve. A landed commit after the
 * branch's own work stays its own, so a head that drops it differs from the approved one.
 */
export function landedRun(approved, main) {
    const onMain = new Set(main.filter((commit) => !commit.merge).map((commit) => commit.patch));
    const own = approved.findIndex((commit) => commit.merge || !onMain.has(commit.patch));
    return own === -1 ? [] : approved.slice(0, own);
}
/**
 * How `head`'s work commits differ from `approved`'s, each change named (changed, dropped, added, reordered); empty
 * when they are the same patches in the same order, all a rebase leaves that `git range-diff` marks `=` throughout.
 * A merge commit on either side always differs: its own changes have no patch to compare.
 */
export function workChanges(approved, head) {
    const merges = [...approved, ...head].filter((commit) => commit.merge).map((commit) => `merge commit ${named(commit)}: rebase it away`);
    const unmatched = head.filter((commit) => !commit.merge);
    const missing = [];
    for (const commit of approved.filter((one) => !one.merge)) {
        const at = unmatched.findIndex((other) => other.patch === commit.patch);
        if (at === -1)
            missing.push(commit);
        else
            unmatched.splice(at, 1);
    }
    const changes = [...merges];
    for (const commit of missing) {
        const at = unmatched.findIndex((other) => other.subject === commit.subject);
        if (at === -1) {
            changes.push(`dropped ${named(commit)}`);
        }
        else {
            changes.push(`changed ${named(commit)}, now ${unmatched[at]?.sha.slice(0, 9) ?? ''}`);
            unmatched.splice(at, 1);
        }
    }
    changes.push(...unmatched.map((commit) => `added ${named(commit)}`));
    if (changes.length === 0 && approved.some((commit, i) => commit.patch !== head[i]?.patch)) {
        changes.push(`reordered, now ${head.map((commit) => commit.sha.slice(0, 9)).join(', ')}`);
    }
    return changes;
}
