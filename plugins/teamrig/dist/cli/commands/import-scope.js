import { KIT_NAME } from "../../core/home.js";
import { addCountText, gateScope, heldScopeLine, scopeMark } from "../../sync/scope-hold.js";
import { capPlan, scopeIssues } from "../../sync/scope.js";
/**
 * Cuts `issues`, as the tracker listed them, to the scope (sync/scope.ts), plans them with `planOf`, caps the adds
 * (sync.maxOpen, sync.maxNewPerSync) and gates them by the scope a person last took (scope-hold.ts). A preview counts
 * the adds already planned at earlier places as held, since it writes nothing.
 */
export function scopePlace(run, issues, planOf) {
    const scoped = scopeIssues(issues, run.request);
    const planned = planOf(scoped.issues);
    const open = run.active + (run.kind === 'preview' ? run.plannedAdds : 0);
    const caps = { maxOpen: run.sync.maxOpen, maxNewPerSync: Math.max(0, run.sync.maxNewPerSync - run.plannedAdds) };
    const capped = capPlan(planned, scoped.issues, run.refOf, run.request, caps, open);
    const gate = gateScope(run.kind, run.taken, scopeMark(run.request), capped.plan);
    // The adds the scope hold kept back are told by its own line, so no CAPPED line counts them as well.
    const waiting = gate.held > 0 ? addsOf(planned) : 0;
    return {
        issues: scoped.issues,
        plan: gate.plan,
        place: gate.place,
        scopeLines: [...narrowLines(run.target, run.request.scope, run.taken, run.request.pick), ...scopeLines(run.target, scoped.outside, gate.held > 0 ? { ...capped, held: 0 } : capped)],
        heldLines: waiting > 0 ? [`HELD ${run.target}: ${addCountText(waiting, run.cut)} issue(s) of a new or wider import scope wait for ${KIT_NAME} issue sync --yes`] : [],
        scopeHolds: gate.tell ? [heldScopeLine(run.source, run.target, waiting, run.sync.maxNewPerSync, run.cut)] : [],
    };
}
/** How many tasks `plan` adds. */
export function addsOf(plan) {
    return plan.steps.filter((step) => step.kind === 'add').length;
}
/**
 * The request a place's list reads: the team's scope with the accept label always counted (an issue a person
 * accepted is always meant for the team), no people of the core's own (the connector names the tracker's), and
 * `held`, the issue numbers the register holds active tasks for there.
 */
export function scopeRequestOf(scope, acceptLabel, held) {
    const labels = scope.labels.some((label) => label.toLowerCase() === acceptLabel.toLowerCase()) ? scope.labels : [...scope.labels, acceptLabel];
    return { scope: { ...scope, labels }, people: [], held };
}
/** The numbers of the issues at `target` that the `active` imported tasks hold, by their refs. */
export function heldAt(target, active, parseRef) {
    return active.flatMap((task) => {
        const at = task.ref === null ? undefined : parseRef(task.ref);
        return at !== undefined && at.repo === target ? [at.number] : [];
    });
}
/**
 * The line a place gets until a person takes its scope with `--yes`: the import reads only the scope's issues, not
 * every open one, and the key that reads them all. A place with its own `pick` (ScopeRequest.pick) reads that pick's
 * issues instead of the people's and labels'. A place whose scope is already `all` gets none.
 */
export function narrowLines(target, scope, taken, pick) {
    if (scope.all || taken?.taken !== undefined) {
        return [];
    }
    const chosen = pick === undefined
        ? [...(scope.assigned === 'team' ? ["the team's people's issues"] : []), ...(scope.labels.length > 0 ? [`those labelled ${scope.labels.join(', ')}`] : [])]
        : [`the issues of its pick (${pick})`];
    const parts = [...chosen, 'the issues its tasks hold'];
    const reads = parts.length === 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`;
    return [`SCOPE ${target}: the import reads only ${reads}; "sync": { "scope": { "all": true } } in the team config reads every open issue`];
}
/**
 * The lines saying what the scope and the caps kept out of a place: a SCOPE line for the issues outside the scope the
 * tracker gave, a CAPPED line for the adds the caps held back, with the key that held them.
 */
export function scopeLines(target, outside, capped) {
    return [
        ...(outside > 0 ? [`SCOPE ${target}: ${outside} issue(s) outside the import scope dropped; sync.scope widens it`] : []),
        ...(capped.held > 0 && capped.key !== undefined ? [`CAPPED ${target}: ${capped.held} more in scope, held for a later run; raise sync.${capped.key} or narrow sync.scope`] : []),
    ];
}
