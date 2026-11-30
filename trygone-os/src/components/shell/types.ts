/** Serializable data passed from the server shell to client shell components. */
export type ShellOrg = {
  id: string;
  name: string;
  slug: string;
  logoPath: string | null;
  roleKeys: string[];
  permissions: string[];
  isOwner: boolean;
  isExternal: boolean;
  isSuperAdmin: boolean;
};

export type ShellUser = {
  id: string;
  name: string | null;
  email: string;
  avatarPath: string | null;
};
