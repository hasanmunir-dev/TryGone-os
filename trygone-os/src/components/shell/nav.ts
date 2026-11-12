import {
  BookOpenIcon,
  BriefcaseBusinessIcon,
  FolderKanbanIcon,
  LayoutDashboardIcon,
  MailIcon,
  MessagesSquareIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UsersIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions/keys";

export type NavItem = {
  label: string;
  /** Path under /o/{slug}; "" is the dashboard. */
  href: string;
  icon: LucideIcon;
  /** Hidden unless the member holds this permission (UI gating only). */
  permission?: Permission;
  /** Built in a later phase: shown disabled. */
  soon?: boolean;
};

export type NavSection = { label?: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    items: [{ label: "Dashboard", href: "", icon: LayoutDashboardIcon }],
  },
  {
    label: "Work",
    items: [
      { label: "Projects", href: "/projects", icon: FolderKanbanIcon, soon: true },
      { label: "Messages", href: "/messages", icon: MessagesSquareIcon, soon: true },
      { label: "Academy", href: "/academy", icon: BookOpenIcon, soon: true },
    ],
  },
  {
    label: "Organization",
    items: [
      { label: "People", href: "/people", icon: UsersIcon, soon: true },
      { label: "HR", href: "/hr", icon: BriefcaseBusinessIcon, permission: "hr.view", soon: true },
      { label: "Finance", href: "/finance", icon: WalletIcon, permission: "finance.view", soon: true },
    ],
  },
  {
    label: "Settings",
    items: [
      { label: "General", href: "/settings", icon: SettingsIcon },
      { label: "Roles", href: "/settings/roles", icon: ShieldCheckIcon },
      { label: "Email logs", href: "/settings/email", icon: MailIcon, permission: "email.view_logs" },
    ],
  },
];

/** Breadcrumb labels for known path segments. */
export const SEGMENT_LABELS: Record<string, string> = {
  settings: "Settings",
  roles: "Roles",
  email: "Email logs",
  projects: "Projects",
  messages: "Messages",
  academy: "Academy",
  people: "People",
  hr: "HR",
  finance: "Finance",
};
