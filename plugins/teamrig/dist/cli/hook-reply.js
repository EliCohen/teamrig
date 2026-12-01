import { hooksOf } from "./host.js";
/**
 * Prints what the host reads for a hook's `reply` to the event `on`; nothing when the hook has nothing to say. Once
 * the text is out, `runtime.replied` hears of the reply, so a reader of refusals (hook-run.ts) never parses the host's
 * output. It sits apart from the hook input readers (commands/hook-input.ts), which load a team's kit, so the input
 * gate every hook run passes (hook-input-gate.ts) writes its refusal through it without loading them.
 */
export function writeReply(runtime, on, reply) {
    if (reply === undefined) {
        return;
    }
    const text = hooksOf(runtime).reply(on, reply);
    if (text !== '') {
        runtime.out.stdout(text);
        runtime.replied?.(on, reply);
    }
}
