import { sha256Of } from "../setup/backup.js";
import { BUNDLE_MANIFEST, bundleFilePath } from "./bundle-format.js";
/** The manifest's text as the bundle holds it: two-space JSON and a closing newline. */
export function manifestText(manifest) {
    return `${JSON.stringify(manifest, null, 2)}\n`;
}
/** The writes of an export plan; the caller writes only a plan with no refusal and no path under no root. */
export function bundleWrites(plan) {
    const text = manifestText(plan.manifest);
    return {
        files: plan.files.map((file) => ({ path: bundleFilePath(file.team, file.path), text: file.text })),
        manifest: { path: BUNDLE_MANIFEST, text, sha256: sha256Of(Buffer.from(text, 'utf8')) },
    };
}
