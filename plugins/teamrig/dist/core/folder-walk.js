import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { errorCode } from "./guards.js";
function kindOfStats(stats) {
    return stats.isSymbolicLink() ? 'link' : stats.isDirectory() ? 'folder' : stats.isFile() ? 'file' : 'other';
}
/** The real filesystem through Node, which reads a Windows junction as a link as it does a symlink. */
export const NODE_FOLDER_LISTING = {
    async entries(dir) {
        let dirents;
        try {
            dirents = await readdir(dir, { withFileTypes: true });
        }
        catch (error) {
            if (errorCode(error) === 'ENOENT') {
                return [];
            }
            throw error;
        }
        const entries = [];
        for (const dirent of dirents) {
            // Windows marks every reparse point a link in a folder listing, a cloud placeholder too; lstat tells a real
            // link (a symlink or a junction) from a file or folder that only carries one.
            const kind = dirent.isSymbolicLink() ? kindOfStats(await lstat(join(dir, dirent.name))) : kindOfStats(dirent);
            entries.push({ name: dirent.name, kind });
        }
        return entries;
    },
};
/** Walks `root` depth first, entering real folders only; `joinPath` joins as the listing's OS does. */
export async function walkFolder(listing, root, joinPath = join) {
    const files = [];
    const links = [];
    const others = [];
    const visit = async (dir) => {
        const entries = [...(await listing.entries(dir))].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        for (const entry of entries) {
            const path = joinPath(dir, entry.name);
            if (entry.kind === 'folder') {
                await visit(path);
            }
            else if (entry.kind === 'file') {
                files.push(path);
            }
            else if (entry.kind === 'link') {
                links.push(path);
            }
            else {
                others.push(path);
            }
        }
    };
    await visit(root);
    return { files, links, others };
}
