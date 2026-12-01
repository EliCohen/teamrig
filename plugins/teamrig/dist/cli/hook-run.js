import { callRefusalOf } from "../hooks/call-refusal.js";
/**
 * The longest a refusal's report may add to a hook's run. The AI CLI takes a hook's answer when its process ends, and
 * a refusing hook past its timeout (15 s in Claude Code's hooks.json) is, on Claude Code, a non-blocking error, so the
 * refused call would run: past this the report is dropped and the hook returns, well inside that timeout on a slow host
 * too.
 */
export const REPORT_DEADLINE_MS = 2_500;
/** `work`, settled or dropped at `ms`, whichever comes first; it never rejects. */
async function withinDeadline(work, ms) {
    let timer;
    const deadline = new Promise((resolve) => {
        timer = setTimeout(resolve, ms);
    });
    try {
        await Promise.race([work.catch(() => undefined), deadline]);
    }
    finally {
        clearTimeout(timer);
    }
}
/** Loaded only once a hook refused, so a hook that passes, as nearly every call does, never loads the team's inbox code. */
async function reportByTeam(runtime, input, refusal) {
    const { reportRefusal } = await import("./hook-refusal-report.js");
    await reportRefusal(runtime, input, refusal);
}
/** Whether a command is one of the hooks an AI CLI runs (`hook <name>`). */
export function isHookCommand(command) {
    return command.startsWith('hook ');
}
/**
 * Runs a hook command and, once it replied with a refusal of a tool call (callRefusalOf), reports the first one
 * through `report`. The hook's replies reach this through `runtime.replied` (writeReply, hook-reply.ts), in the
 * core's terms, so no host's output format is read; the listener given replaces any outer one, so a hook run inside
 * another is reported once. The hook reads its stdin through a copy kept for the report. A report that fails, throws
 * or outlasts `deadlineMs` is dropped: the hook's answer and exit code stand either way.
 */
export async function runHook(command, args, runtime, report = reportByTeam, deadlineMs = REPORT_DEADLINE_MS) {
    let input;
    const readStdin = () => (input ??= runtime.readStdin());
    let refusal;
    const replied = (on, reply) => {
        refusal ??= callRefusalOf(on, reply);
    };
    const code = await command(args, { ...runtime, readStdin, replied });
    const found = refusal;
    if (found !== undefined) {
        await withinDeadline(readStdin().then((text) => report(runtime, text, found)), deadlineMs);
    }
    return code;
}
