/** Whether a run of the CLI's entry is one of the hooks an AI CLI starts: its hooks file runs `main.js hook <name>`. */
export function isHookRun(argv) {
    return argv[0] === 'hook';
}
/** Settles once every line written to `stream` before it has gone out, or once the stream failed (a reader that closed). */
function flushed(stream) {
    return new Promise((resolve) => {
        stream.write('', () => resolve());
    });
}
/**
 * Ends a hook's process with `code` once its `streams` are flushed (T2971). The AI CLI takes a hook's answer when
 * its process ends, and work the hook dropped, such as a refusal report past its deadline, still holds the event loop
 * with its pending file and child-process I/O: ending here makes the drop real, so the answer lands inside the hook's
 * timeout however slow that work is.
 */
export async function exitHook(code, streams, exit) {
    await Promise.all(streams.map(flushed));
    return exit(code);
}
