import { unprovedOwnerProof } from "./port.js";
import { systemRootOfLoadedModules } from "./system-root.js";
import { WINDOWS_HELLO_MAX_BYTES, WINDOWS_HELLO_TIMEOUT_MS, windowsHelloOwnerProof } from "./windows-hello.js";
/**
 * The owner's proof adapter teamrig runs for each id on this system (T4758, T5967): Windows Hello on Windows, with its
 * runner built under WINDOWS_HELLO_TIMEOUT_MS and WINDOWS_HELLO_MAX_BYTES and its Windows folder read from the loaded
 * modules, never the environment (security read T5962 N1, N2). Every other id, or Windows Hello off Windows, stays
 * unproved, so its owner-only acts keep the decision queue.
 */
export function systemOwnerProof(ports) {
    return (id) => {
        if (id !== 'windows-hello' || ports.platform !== 'win32')
            return unprovedOwnerProof(id);
        return windowsHelloOwnerProof({
            run: ports.runner(WINDOWS_HELLO_TIMEOUT_MS, WINDOWS_HELLO_MAX_BYTES),
            systemRoot: systemRootOfLoadedModules(ports.loadedModules()),
        });
    };
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** The module paths a Node diagnostic report lists under `sharedObjects`; none for any other shape. */
export function loadedModulesOfReport(report) {
    if (!isRecord(report))
        return [];
    const shared = report['sharedObjects'];
    if (!Array.isArray(shared))
        return [];
    return shared.filter((path) => typeof path === 'string');
}
/** The system modules this Node process loaded, from its diagnostic report (written to no file). */
export function nodeLoadedModules() {
    return loadedModulesOfReport(process.report.getReport());
}
