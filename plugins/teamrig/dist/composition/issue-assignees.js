import { sessionLogins } from "../issues/status-push.js";
/**
 * The team's issue assignees, read from its tracker settings in one place, so the commands that assign issues (issue
 * push, the sync's push, issue migrate, issue reply, issue assign) name no tracker of their own.
 */
export function issueAssigneesOf(config) {
    return { logins: sessionLogins(config.github.owners), design: config.github.designAssignees };
}
