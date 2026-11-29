import { writeSync } from 'node:fs';
import { errorMessage } from "../core/guards.js";
/**
 * The variable the session launcher (src/open/session-launcher.ts) sets for a `launch --step` it starts: the number of
 * the pipe it reads that step's plan from. Only a step started with it hands a plan on, so no other open file of the
 * process is ever written to.
 */
export const STEP_HANDOFF_VAR = 'TEAMRIG_STEP_HANDOFF';
/** The pipe number `env` names, when it is a whole number above stderr's 2. */
export function handoffPipeOf(env) {
    const value = env[STEP_HANDOFF_VAR]?.trim();
    if (value === undefined || !/^\d+$/.test(value)) {
        return undefined;
    }
    const pipe = Number(value);
    return pipe > 2 ? pipe : undefined;
}
/** The real handoff: one write of the plan to the pipe `$TEAMRIG_STEP_HANDOFF` names, read by the launcher once this step exits. */
export function nodeStepHandoff(env, write = (pipe, text) => {
    writeSync(pipe, text);
}) {
    return {
        give: async (run) => {
            const pipe = handoffPipeOf(env);
            if (pipe === undefined) {
                return { kind: 'none' };
            }
            try {
                write(pipe, JSON.stringify(run));
                return { kind: 'given' };
            }
            catch (error) {
                return { kind: 'failed', error: errorMessage(error) };
            }
        },
    };
}
