import { BookmarkIcon, BugIcon, CheckSquareIcon, CornerDownRightIcon, ZapIcon, type LucideIcon } from "lucide-react";
import type { Database } from "@/types/database.types";

type Enums = Database["public"]["Enums"];
export type TaskType = Enums["task_type"];
export type TaskPriority = Enums["task_priority"];
export type ProjectRole = Enums["project_role"];
export type ProjectStatus = Enums["project_status"];
export type ProjectVisibility = Enums["project_visibility"];

export const TASK_TYPES: Record<TaskType, { label: string; icon: LucideIcon; className: string }> = {
  epic: { label: "Epic", icon: ZapIcon, className: "text-clay" },
  story: { label: "Story", icon: BookmarkIcon, className: "text-primary" },
  task: { label: "Task", icon: CheckSquareIcon, className: "text-muted-foreground" },
  bug: { label: "Bug", icon: BugIcon, className: "text-destructive" },
  subtask: { label: "Subtask", icon: CornerDownRightIcon, className: "text-muted-foreground" },
};

export const PRIORITIES: Record<TaskPriority, { label: string; className: string }> = {
  none: { label: "No priority", className: "text-muted-foreground" },
  low: { label: "Low", className: "text-muted-foreground" },
  medium: { label: "Medium", className: "text-foreground" },
  high: { label: "High", className: "text-accent-foreground" },
  urgent: { label: "Urgent", className: "text-destructive" },
};

export const PROJECT_ROLES: Record<ProjectRole, string> = {
  lead: "Lead: manages the project",
  member: "Member: creates and edits tasks",
  viewer: "Viewer: views and comments",
};

export const PROJECT_STATUSES: Record<ProjectStatus, string> = {
  planned: "Planned",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  archived: "Archived",
};

export const VISIBILITIES: Record<ProjectVisibility, string> = {
  private: "Private: only people added below",
  organization: "Organization: every internal member can view",
};

export const keysOf = <T extends string>(record: Record<T, unknown>) => Object.keys(record) as [T, ...T[]];

export const LABEL_COLORS = {
  "#315B45": "Forest",
  "#C47759": "Clay",
  "#2F6690": "Blue",
  "#7A5C99": "Purple",
  "#B08900": "Gold",
  "#B23A48": "Red",
  "#74796F": "Grey",
} as const;
