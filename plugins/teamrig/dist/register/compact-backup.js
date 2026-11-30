import { basename, join } from 'node:path';
import { folderStamp } from "../install/install-teamrig.js";
/** The folder name a compact run's copies go in, under the team's backups folder; `-<n>` when a run that second took it. */
export function compactBackupName(now, attempt = 0) {
    return `compact-${folderStamp(now)}${attempt === 0 ? '' : `-${attempt}`}`;
}
/** A copy that could not be made whole: the run that asked for it writes nothing it would have replaced. */
export class BackupFailedError extends Error {
    constructor(source, reason) {
        super(`the copy of ${source} could not be kept, so nothing was written: ${reason}`);
        this.name = 'BackupFailedError';
    }
}
/**
 * The dated copies `teamrig compact` keeps of each state file before it replaces it (T6072): the tail, the snapshot,
 * a segment a stopped rotation left, a hook log it trims. A rotation never loses a line (rotate.ts), but a snapshot
 * folded wrong is only repaired from the archive by code, and no session may copy the state folder by hand, so
 * the run keeps the files it replaces itself. Each copy is created, never overwritten, then read back and held
 * against the source; any failure throws before the caller writes. A copy keeps the file's name, so the folder
 * reads as the state folder did; a file that is not there is skipped. The first copy picks the folder: the run's
 * time, or the next free `-<n>` of it when an earlier run that second holds it.
 */
export class CompactBackup {
    #files;
    #backupsDir;
    #now;
    #copied = [];
    #folder;
    constructor(files, backupsDir, now) {
        this.#files = files;
        this.#backupsDir = backupsDir;
        this.#now = now;
    }
    /** The folder the copies went in; undefined until the first copy. */
    get folder() {
        return this.#folder;
    }
    /** The copies made so far, in the order they were made. */
    get copied() {
        return this.#copied;
    }
    /** Copies each file that is there into the folder; throws BackupFailedError when one cannot be kept whole. */
    async keep(sources) {
        for (const source of sources) {
            await this.#keepOne(source);
        }
    }
    async #folderToUse() {
        if (this.#folder !== undefined) {
            return this.#folder;
        }
        for (let attempt = 0;; attempt += 1) {
            const folder = join(this.#backupsDir, compactBackupName(this.#now, attempt));
            if ((await this.#files.list(folder)).length === 0) {
                this.#folder = folder;
                return folder;
            }
        }
    }
    async #keepOne(source) {
        const text = await this.#files.read(source);
        if (text === undefined) {
            return;
        }
        const target = join(await this.#folderToUse(), basename(source));
        const created = await this.#files.createExclusive(target, text).catch((error) => {
            throw new BackupFailedError(source, String(error));
        });
        if (!created) {
            throw new BackupFailedError(source, `${target} is there already`);
        }
        const back = await this.#files.read(target);
        if (back !== text) {
            throw new BackupFailedError(source, `${target} does not read back as the file it copies`);
        }
        this.#copied.push(target);
    }
}
