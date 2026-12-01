import { isRecord } from "../../core/guards.js";
/** What a JSON settings text that is not an object reads as; it never quotes the text, which can hold a credential. */
export const NOT_A_JSON_OBJECT = 'not a JSON object';
/** The text as a JSON object, a leading byte order mark skipped, else the problem. */
export function parseJsonObject(text) {
    let parsed;
    try {
        parsed = JSON.parse(text.replace(/^﻿/, ''));
    }
    catch {
        return { ok: false, problem: NOT_A_JSON_OBJECT };
    }
    return isRecord(parsed) ? { ok: true, value: parsed } : { ok: false, problem: NOT_A_JSON_OBJECT };
}
/** Settings as a JSON settings host writes them: two-space JSON and a final line break. */
export function formatJsonObject(record) {
    return `${JSON.stringify(record, null, 2)}\n`;
}
/** The permissions document of a host that keeps its rules in a JSON settings file at `path`. */
export function jsonSettingsDocument(path, backupName) {
    return { path, backupName, backupExtension: '.json', parse: parseJsonObject, format: formatJsonObject };
}
