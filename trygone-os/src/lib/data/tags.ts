// Cache tags for server-cached data. Invalidate with updateTag() in Server
// Actions (or revalidateTag() in Route Handlers) after every write that
// changes what the tag covers. Tags hold ids only, never personal data.
export const tags = {
  /** A user's memberships, roles and effective permissions (the org switcher). */
  userOrgs: (userId: string) => `user:${userId}:orgs`,
  /** A user's profile (name, display name, avatar). */
  userProfile: (userId: string) => `user:${userId}:profile`,
  /** Everything about one organization: profile, settings, member counts. */
  org: (orgId: string) => `org:${orgId}`,
  /** Roles and role permissions of one organization. */
  orgRoles: (orgId: string) => `org:${orgId}:roles`,
  /** The global permission catalog (changes only with migrations). */
  permissions: "permissions",
  /** Who is a platform admin (only used to show the /admin link). */
  platformAdmins: "platform-admins",
};
