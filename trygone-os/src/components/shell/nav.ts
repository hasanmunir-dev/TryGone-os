import {
  AwardIcon,
  FileTextIcon,
  BriefcaseBusinessIcon,
  MegaphoneIcon,
  Users2Icon,
  FolderKanbanIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  MailIcon,
  MessagesSquareIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/permissions/keys";

export type NavItem = {
  label: string;
  /** Path under /o/{slug}; "" is the dashboard. */
  href: string;
  icon: LucideIcon;
  /** Hidden unless the member holds this permission, or any of them (UI gating only). */
  permission?: Permission | Permission[];
  /** Also shown to clients. Everything else is for internal members only. */
  client?: boolean;
};

export type NavSection = { label?: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    items: [{ label: "Dashboard", href: "", icon: LayoutDashboardIcon, client: true }],
  },
  {
    label: "Work",
    items: [
      { label: "Projects", href: "/projects", icon: FolderKanbanIcon, client: true },
      { label: "My tasks", href: "/tasks", icon: ListChecksIcon },
      { label: "Messages", href: "/messages", icon: MessagesSquareIcon, client: true },
      { label: "Certificates", href: "/certificates", icon: AwardIcon },
      { label: "Letters", href: "/letters", icon: FileTextIcon },
      { label: "Opportunities", href: "/opportunities", icon: MegaphoneIcon, permission: ["opportunities.manage", "opportunities.applications"] },
    ],
  },
  {
    label: "Organization",
    items: [
      { label: "People", href: "/people", icon: UsersIcon },
      { label: "Teams", href: "/teams", icon: Users2Icon },
      { label: "HR", href: "/hr", icon: BriefcaseBusinessIcon },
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
  tasks: "Tasks",
  list: "List",
  discussion: "Discussion",
  access: "People",
  messages: "Messages",
  people: "People",
  hr: "HR",
  teams: "Teams",
  leave: "Leave",
  attendance: "Attendance",
  employees: "Employees",
  reviews: "Reviews",
  sprints: "Sprints",
  certificates: "Certificates",
  letters: "Letters",
  new: "Generate",
  templates: "Templates",
  add: "Add",
  opportunities: "Opportunities",
  applications: "Applications",
  api: "API access",
  edit: "Edit",
};
