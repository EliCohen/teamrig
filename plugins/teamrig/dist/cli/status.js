import { resolveKitHome } from "../core/home.js";
import { KIT_VERSION } from "../core/version.js";
import { CORE_STEPS } from "../install/core-steps.js";
import { checkInstall, PROBE_TIMEOUT_MS } from "../install/steps.js";
import { cliLauncherFolder } from "../restore/cli-launcher.js";
import { hostNameOf } from "./host.js";
/**
 * The install steps every host shares (install/core-steps.ts), each probed under `PROBE_TIMEOUT_MS`, side by side:
 * PATH searches and an in-process version read, no program started and no network, so a session's start can run them.
 */
export async function installResults(runtime, team) {
    const kitBin = cliLauncherFolder(resolveKitHome(runtime.env, runtime.userHome));
    const deps = { env: runtime.env, platform: runtime.platform, probe: runtime.probe, requirements: runtime.requirements, script: runtime.self.script, kitBin, team };
    return checkInstall(CORE_STEPS, deps, { timeoutMs: PROBE_TIMEOUT_MS, sleep: runtime.idleSleep });
}
/** The seat of the team session `id` names in `config`: the lead's, a member's, or none when `id` is no session of it. */
export function seatOf(roster, config, id) {
    if (id === undefined) {
        return { kind: 'unbound' };
    }
    return { kind: 'bound', session: roster.nameOf(id) ?? id, lead: config.roles.lead === id };
}
/**
 * The status report (status/report.ts) of this run: the running version, its AI CLI, `team`, and the install probes,
 * read once here so `doctor` and the session-start hook show the same thing.
 */
export async function readStatus(runtime, team, look) {
    return { version: KIT_VERSION, host: hostNameOf(runtime), team, install: await installResults(runtime, look) };
}
