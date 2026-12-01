import { isRecord } from "../core/guards.js";
import { KIT_NAME } from "../core/home.js";
import { EnvAssignments } from "../secret-guard/env-assignments.js";
import { ToolOutputRedactor } from "../secret-guard/redactor.js";
/**
 * The finders and redactor shared by `hook secret-redact` and `teamrig redact-exec`, so both paths redact the exact
 * same secret shapes and variable assignments.
 */
export function secretFindersOf(rules) {
    return [rules.shapes, new EnvAssignments(rules.names)];
}
export function redactorOf(rules) {
    return new ToolOutputRedactor(secretFindersOf(rules));
}
/**
 * The result to redact: the answer of the event's call where its host takes a replacement for it (T1369), since the
 * replacement must keep the answer's shape; undefined for any other call's, which stays as it is.
 */
export function redactableResultOf(event) {
    const { call } = event;
    return call?.replaceable === undefined ? undefined : { tool: call.name, response: call.replaceable };
}
/**
 * The result to withhold (T5569): the answer of the event's call where its host takes no replacement for it but takes
 * it from the model whole when the hook blocks after the call; undefined where `redactableResultOf` gives one, and where
 * a block leaves the answer in place. An answer that is no object is scanned as `{ output: <answer> }`.
 */
export function withheldResultOf(event) {
    const { call } = event;
    if (call === undefined || call.replaceable !== undefined || call.withheldOnBlock === undefined) {
        return undefined;
    }
    const answer = call.withheldOnBlock;
    return { tool: call.name, response: isRecord(answer) ? answer : { output: answer } };
}
/** Who rotates a leaked secret: the team's security reviewer, else its lead; "the lead" when the config did not load. */
export function rotatorOf(load) {
    return load?.status === 'loaded' ? (load.config.roles.securityReviewer ?? load.config.roles.lead) : 'the lead';
}
const distinct = (values) => [...new Set(values)].join(', ');
/**
 * What the model does about the leak: nothing more where every kind has its rotation task, which it is told; else it
 * asks the rotator for one, told why filing it failed.
 */
export function rotationText(rotator, rotations) {
    const tasks = rotations.flatMap((rotation) => ('task' in rotation ? [rotation.task] : []));
    const problems = rotations.flatMap((rotation) => ('problem' in rotation ? [rotation.problem] : []));
    if (problems.length === 0) {
        return `${rotator} rotates it in ${distinct(tasks)}.`;
    }
    const ask = `ask ${rotator} to rotate ${tasks.length === 0 ? 'it' : 'the rest'} with a register task (filing one failed: ${distinct(problems)}).`;
    return tasks.length === 0 ? ask : `${rotator} rotates it in ${distinct(tasks)}; ${ask}`;
}
/** The line for the model: the kinds found, never a value, what becomes of them, and whether part of the result went unscanned. */
export function redactedLine(redaction, rotation) {
    const line = leakLine(redaction.classes, 'redacted', rotation);
    return redaction.cut ? `${line} Part of the result was past the scan's cap and was not checked.` : line;
}
/**
 * The line for the model in place of a withheld result (T5569): the kinds found, never a value, what becomes of them,
 * and how to get the rest. The whole result is withheld, so no part the scan's cap left unchecked reaches the model.
 */
export function withheldLine(redaction, rotation) {
    return `${leakLine(redaction.classes, 'withheld whole', rotation)} To see the rest of the result, run the step again so that its output leaves the secret out.`;
}
function leakLine(classes, done, rotation) {
    return `${KIT_NAME}: this result held a secret (${classes.join(', ')}); it was ${done} before you saw it. Treat it as leaked: ${rotation} Do not print it again.`;
}
