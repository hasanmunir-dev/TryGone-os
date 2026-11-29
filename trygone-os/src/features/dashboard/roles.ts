import "server-only";
import type { MyOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";
import type { PANELS, STATS } from "./cards";

export type Dashboard = {
  intro: string;
  stats: (keyof typeof STATS)[];
  panels: (keyof typeof PANELS)[];
};

/** What each built-in role sees first. A person with several gets the first one listed here. */
const BY_ROLE: Record<string, Dashboard> = {
  owner: {
    intro: "The whole organization at a glance.",
    stats: ["members", "activeProjects", "openTasks", "overdueTasks", "pendingLeave", "invitations"],
    panels: ["projects", "overdue", "pendingLeave", "recentMembers"],
  },
  admin: {
    intro: "People, access and how the work is going.",
    stats: ["members", "invitations", "teams", "activeProjects", "unassigned", "pendingLeave"],
    panels: ["invitations", "recentMembers", "projects", "pendingLeave"],
  },
  hr_manager: {
    intro: "Your people today.",
    stats: ["headcount", "presentToday", "awayToday", "pendingLeave", "openReviews", "newMembers"],
    panels: ["pendingLeave", "awayToday", "reviews", "holidays"],
  },
  finance_manager: {
    intro: "Money waiting for you.",
    stats: ["expenses", "invoices", "approvedExpenses", "budgets", "leaveLeft", "myOpen"],
    panels: ["expenses", "myTasks", "holidays"],
  },
  program_manager: {
    intro: "Your programs and the people running them.",
    stats: ["activeProjects", "openTasks", "dueSoon", "overdueTasks", "teamPeople", "invitations"],
    panels: ["projects", "deadlines", "myTeams", "teamTasks"],
  },
  project_manager: {
    intro: "Delivery across your projects.",
    stats: ["activeProjects", "sprints", "openTasks", "inReview", "unassigned", "overdueTasks"],
    panels: ["sprints", "workload", "overdue", "reviewQueue"],
  },
  trainer: {
    intro: "Your sessions and the work you owe.",
    stats: ["myOpen", "myDueSoon", "myInReview", "myProjects", "unread", "leaveLeft"],
    panels: ["myTasks", "reviewQueue", "projects"],
  },
  mentor: {
    intro: "The people you look after.",
    stats: ["teamPeople", "teamOpen", "myOpen", "unread", "myDays", "leaveLeft"],
    panels: ["myTeams", "teamTasks", "myTasks"],
  },
  employee: {
    intro: "Your work this week.",
    stats: ["myOpen", "myDueSoon", "myOverdue", "myDone", "leaveLeft", "myDays"],
    panels: ["myTasks", "projects", "holidays"],
  },
  intern: {
    intro: "Your internship so far.",
    stats: ["myOpen", "myDone", "myDueSoon", "myDays", "leaveLeft", "nextHoliday"],
    panels: ["myTasks", "myTeams", "holidays"],
  },
  student: {
    intro: "Your projects and what's coming up.",
    stats: ["myProjects", "progress", "myOpen", "unread", "myDays", "nextHoliday"],
    panels: ["projects", "myTasks", "holidays"],
  },
};

const CLIENT: Dashboard = {
  intro: "How your work is going.",
  stats: ["myProjects", "progress", "openTasks", "inReview", "doneThisWeek"],
  panels: ["projects", "recentlyDone"],
};

/** Roles the organization made itself: built from what they allow. */
function fromPermissions(org: MyOrganization): Dashboard {
  const stats: Dashboard["stats"] = ["myOpen", "myOverdue"];
  const panels: Dashboard["panels"] = ["myTasks"];
  if (can(org, "leave.approve")) {
    stats.push("pendingLeave");
    panels.push("pendingLeave");
  }
  if (can(org, "teams.manage")) {
    stats.push("teamPeople", "teamOpen");
    panels.push("teamTasks", "myTeams");
  }
  if (can(org, "projects.view_all") || can(org, "projects.create")) {
    stats.push("activeProjects", "unassigned");
    panels.push("projects");
  }
  if (can(org, "members.invite")) stats.push("invitations");
  if (can(org, "finance.view")) stats.push("expenses");
  if (stats.length < 6) stats.push("leaveLeft", "myDays", "unread", "nextHoliday");
  if (panels.length < 2) panels.push("projects", "holidays");
  return { intro: "Your work and what you look after.", stats: stats.slice(0, 6), panels: panels.slice(0, 4) };
}

export function dashboardFor(org: MyOrganization): Dashboard {
  if (org.isExternal) return CLIENT;
  if (org.isOwner) return BY_ROLE.owner; // owners and super admins
  return Object.entries(BY_ROLE).find(([key]) => org.roleKeys.includes(key))?.[1] ?? fromPermissions(org);
}
