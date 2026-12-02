import "server-only";
import {
  AlertTriangleIcon,
  BriefcaseBusinessIcon,
  CalendarCheckIcon,
  CalendarDaysIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  ClockIcon,
  FolderKanbanIcon,
  ListChecksIcon,
  MailIcon,
  MessagesSquareIcon,
  PalmtreeIcon,
  PiggyBankIcon,
  ReceiptIcon,
  TimerIcon,
  UserPlusIcon,
  Users2Icon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { formatDate } from "@/lib/format";
import { getProjects } from "@/features/projects/queries";
import { getNames } from "@/features/members/directory";
import {
  countDepartments,
  countEmployees,
  getActiveSprints,
  getFinance,
  getLeave,
  getMembers,
  getMyDaysThisMonth,
  getMyLeaveLeft,
  getOpenReviews,
  getPendingInvitations,
  getPresentToday,
  getTasks,
  getTeamsOverview,
  getToday,
  getUnreadMessages,
  getUpcomingHolidays,
  type DashTask,
  type Scope,
} from "./data";

export type Stat = {
  label: string;
  value: number | string;
  hint?: string;
  href?: string;
  icon: LucideIcon;
  /** Something that needs attention. */
  alert?: boolean;
};

export type PanelRow = {
  id: string;
  title: string;
  detail?: string;
  href?: string;
  progress?: { done: number; total: number };
};

export type Panel = { title: string; href?: string; empty: string; rows: PanelRow[] };

const ROWS = 6;
const base = ({ org }: Scope) => `/o/${org.slug}`;
const tasks = ({ org }: Scope) => getTasks(org.id, org.slug);
const open = (list: DashTask[]) => list.filter((t) => !t.done);
const mine = (list: DashTask[], userId: string) => list.filter((t) => t.assigneeIds.includes(userId));
const byDue = (a: DashTask, b: DashTask) => (a.due ?? Infinity) - (b.due ?? Infinity);

async function overdue(list: DashTask[], orgId: string) {
  const { now } = await getToday(orgId);
  return open(list).filter((t) => t.due !== null && t.due < now);
}
async function dueSoon(list: DashTask[], orgId: string) {
  const { now, soon } = await getToday(orgId);
  return open(list).filter((t) => t.due !== null && t.due >= now && t.due <= soon);
}
const activeProjects = async ({ org }: Scope) => (await getProjects(org.id)).filter((p) => p.status === "active");

// ── Numbers ─────────────────────────────────────────────────────────────

export const STATS = {
  members: async (s) => {
    const members = await getMembers(s.org.id);
    const clients = members.filter((m) => m.isClient).length;
    return { label: "Members", value: members.length - clients, hint: `plus ${clients} client${clients === 1 ? "" : "s"}`, href: `${base(s)}/people`, icon: UsersIcon };
  },
  newMembers: async (s) => {
    const [members, { monthAgo }] = await Promise.all([getMembers(s.org.id), getToday(s.org.id)]);
    return { label: "Joined in 30 days", value: members.filter((m) => Date.parse(m.joinedAt) > monthAgo).length, href: `${base(s)}/people`, icon: UserPlusIcon };
  },
  invitations: async (s) => ({ label: "Invitations waiting", value: (await getPendingInvitations(s.org.id)).length, href: `${base(s)}/people`, icon: MailIcon }),
  teams: async (s) => {
    const [teams, departments] = await Promise.all([getTeamsOverview(s.org.id, s.userId), countDepartments(s.org.id)]);
    return { label: "Teams", value: teams.all.length, hint: `${departments} department${departments === 1 ? "" : "s"}`, href: `${base(s)}/teams`, icon: Users2Icon };
  },
  teamPeople: async (s) => {
    const teams = await getTeamsOverview(s.org.id, s.userId);
    return { label: "People in my teams", value: teams.people.length, hint: `${teams.mine.length} team${teams.mine.length === 1 ? "" : "s"}`, href: `${base(s)}/teams`, icon: Users2Icon };
  },
  teamOpen: async (s) => {
    const [list, teams] = await Promise.all([tasks(s), getTeamsOverview(s.org.id, s.userId)]);
    const ids = new Set(teams.people);
    return { label: "My teams' open tasks", value: open(list).filter((t) => t.assigneeIds.some((id) => ids.has(id))).length, href: `${base(s)}/projects`, icon: ListChecksIcon };
  },

  activeProjects: async (s) => ({ label: "Active projects", value: (await activeProjects(s)).length, href: `${base(s)}/projects`, icon: FolderKanbanIcon }),
  myProjects: async (s) => ({ label: "Projects", value: (await getProjects(s.org.id)).length, hint: "you can open", href: `${base(s)}/projects`, icon: FolderKanbanIcon }),
  progress: async (s) => {
    const list = (await tasks(s)).filter((t) => !t.isSubtask);
    const done = list.filter((t) => t.done).length;
    return { label: "Overall progress", value: list.length ? `${Math.round((done / list.length) * 100)}%` : "—", hint: `${done} of ${list.length} tasks done`, icon: CheckCircle2Icon };
  },
  openTasks: async (s) => ({ label: "Open tasks", value: open(await tasks(s)).length, href: `${base(s)}/projects`, icon: ListChecksIcon }),
  overdueTasks: async (s) => {
    const value = (await overdue(await tasks(s), s.org.id)).length;
    return { label: "Overdue tasks", value, alert: value > 0, href: `${base(s)}/projects`, icon: AlertTriangleIcon };
  },
  dueSoon: async (s) => ({ label: "Due in 7 days", value: (await dueSoon(await tasks(s), s.org.id)).length, hint: "across your projects", href: `${base(s)}/projects`, icon: TimerIcon }),
  unassigned: async (s) => {
    const value = open(await tasks(s)).filter((t) => !t.isSubtask && !t.assigneeIds.length).length;
    return { label: "Unassigned tasks", value, href: `${base(s)}/projects`, icon: UserPlusIcon };
  },
  inReview: async (s) => ({ label: "In review", value: (await tasks(s)).filter((t) => t.inReview).length, href: `${base(s)}/projects`, icon: ClipboardCheckIcon }),
  doneThisWeek: async (s) => {
    const [list, { weekAgo }] = await Promise.all([tasks(s), getToday(s.org.id)]);
    return { label: "Finished this week", value: list.filter((t) => t.done && t.done > weekAgo).length, icon: CheckCircle2Icon };
  },
  sprints: async (s) => ({ label: "Active sprints", value: (await getActiveSprints(s.org.id)).length, href: `${base(s)}/projects`, icon: TimerIcon }),

  myOpen: async (s) => ({ label: "My open tasks", value: open(mine(await tasks(s), s.userId)).length, href: `${base(s)}/tasks`, icon: ListChecksIcon }),
  myOverdue: async (s) => {
    const value = (await overdue(mine(await tasks(s), s.userId), s.org.id)).length;
    return { label: "My overdue tasks", value, alert: value > 0, href: `${base(s)}/tasks`, icon: AlertTriangleIcon };
  },
  myDueSoon: async (s) => ({ label: "Mine due in 7 days", value: (await dueSoon(mine(await tasks(s), s.userId), s.org.id)).length, href: `${base(s)}/tasks`, icon: ClockIcon }),
  myInReview: async (s) => ({ label: "My work in review", value: mine(await tasks(s), s.userId).filter((t) => t.inReview).length, href: `${base(s)}/tasks`, icon: ClipboardCheckIcon }),
  myDone: async (s) => {
    const [list, { monthAgo }] = await Promise.all([tasks(s), getToday(s.org.id)]);
    return { label: "I finished in 30 days", value: mine(list, s.userId).filter((t) => t.done && t.done > monthAgo).length, icon: CheckCircle2Icon };
  },
  unread: async (s) => {
    const value = await getUnreadMessages(s.org.id);
    return { label: "Unread messages", value, alert: value > 0, href: `${base(s)}/messages`, icon: MessagesSquareIcon };
  },
  leaveLeft: async (s) => {
    const leave = await getMyLeaveLeft(s.org.id, s.userId);
    return { label: leave ? `${leave.name} left` : "Leave", value: leave ? leave.left : "—", hint: leave?.pending ? `${leave.pending} days pending` : "days this year", href: `${base(s)}/hr`, icon: PalmtreeIcon };
  },
  myDays: async (s) => ({ label: "Days present this month", value: await getMyDaysThisMonth(s.org.id, s.userId), href: `${base(s)}/hr`, icon: CalendarCheckIcon }),
  nextHoliday: async (s) => {
    const next = (await getUpcomingHolidays(s.org.id))[0];
    return { label: "Next holiday", value: next ? formatDate(next.holiday_date) : "—", hint: next?.name, href: `${base(s)}/hr`, icon: CalendarDaysIcon };
  },

  headcount: async (s) => ({ label: "Employee records", value: await countEmployees(s.org.id), href: `${base(s)}/hr/employees`, icon: BriefcaseBusinessIcon }),
  presentToday: async (s) => ({ label: "Present today", value: await getPresentToday(s.org.id), href: `${base(s)}/hr/attendance`, icon: CalendarCheckIcon }),
  awayToday: async (s) => ({ label: "On leave today", value: (await getLeave(s.org.id)).away.length, href: `${base(s)}/hr/leave`, icon: PalmtreeIcon }),
  pendingLeave: async (s) => {
    const value = (await getLeave(s.org.id)).pending.length;
    return { label: "Leave to decide", value, alert: value > 0, href: `${base(s)}/hr/leave`, icon: ClockIcon };
  },
  openReviews: async (s) => ({ label: "Reviews in progress", value: (await getOpenReviews(s.org.id)).length, href: `${base(s)}/hr/reviews`, icon: ClipboardCheckIcon }),

  expenses: async (s) => {
    const value = (await getFinance(s.org.id)).awaiting.length;
    return { label: "Expenses to approve", value, alert: value > 0, icon: ReceiptIcon };
  },
  approvedExpenses: async (s) => ({ label: "Approved this month", value: (await getFinance(s.org.id)).approvedThisMonth, hint: "expense claims", icon: CheckCircle2Icon }),
  invoices: async (s) => {
    const finance = await getFinance(s.org.id);
    return { label: "Unpaid invoices", value: finance.unpaidInvoices, hint: `${finance.overdueInvoices} overdue`, alert: finance.overdueInvoices > 0, icon: ReceiptIcon };
  },
  budgets: async (s) => ({ label: "Active budgets", value: (await getFinance(s.org.id)).activeBudgets, icon: PiggyBankIcon }),
} satisfies Record<string, (scope: Scope) => Promise<Stat>>;

// ── Lists ───────────────────────────────────────────────────────────────

const zone = async (s: Scope) => (await getToday(s.org.id)).timeZone;

const taskRows = (list: DashTask[], timeZone: string): PanelRow[] =>
  list.slice(0, ROWS).map((t) => ({
    id: t.id,
    title: t.title,
    detail: `${t.key}${t.due ? ` · due ${formatDate(new Date(t.due).toISOString(), timeZone)}` : ""}`,
    href: t.href,
  }));

export const PANELS = {
  myTasks: async (s) => ({
    title: "My next tasks",
    href: `${base(s)}/tasks`,
    empty: "Nothing is assigned to you.",
    rows: taskRows(open(mine(await tasks(s), s.userId)).sort(byDue), await zone(s)),
  }),
  overdue: async (s) => ({
    title: "Overdue",
    empty: "Nothing is overdue.",
    rows: taskRows((await overdue(await tasks(s), s.org.id)).sort(byDue), await zone(s)),
  }),
  deadlines: async (s) => ({
    title: "Coming deadlines",
    empty: "Nothing is due in the next 7 days.",
    rows: taskRows((await dueSoon(await tasks(s), s.org.id)).sort(byDue), await zone(s)),
  }),
  reviewQueue: async (s) => ({
    title: "Waiting for review",
    empty: "Nothing is waiting for review.",
    rows: taskRows((await tasks(s)).filter((t) => t.inReview).sort(byDue), await zone(s)),
  }),
  recentlyDone: async (s) => ({
    title: "Recently finished",
    empty: "Nothing finished yet.",
    rows: taskRows((await tasks(s)).filter((t) => t.done).sort((a, b) => b.done! - a.done!), await zone(s)),
  }),
  teamTasks: async (s) => {
    const [list, teams] = await Promise.all([tasks(s), getTeamsOverview(s.org.id, s.userId)]);
    const ids = new Set(teams.people);
    return {
      title: "My teams are working on",
      empty: "No open tasks for your teams.",
      rows: taskRows(open(list).filter((t) => t.assigneeIds.some((id) => ids.has(id))).sort(byDue), await zone(s)),
    };
  },
  projects: async (s) => {
    const projects = await getProjects(s.org.id);
    return {
      title: "Project progress",
      href: `${base(s)}/projects`,
      empty: "No projects yet.",
      rows: projects.slice(0, ROWS).map((p) => ({
        id: p.id,
        title: p.name,
        detail: `${p.doneTasks} of ${p.totalTasks} tasks done`,
        href: `${base(s)}/projects/${p.key}`,
        progress: { done: p.doneTasks, total: p.totalTasks },
      })),
    };
  },
  sprints: async (s) => {
    const [sprints, list] = await Promise.all([getActiveSprints(s.org.id), tasks(s)]);
    return {
      title: "Active sprints",
      empty: "No sprint is running.",
      rows: sprints.slice(0, ROWS).map((sprint) => {
        const inside = list.filter((t) => t.sprintId === sprint.id && !t.isSubtask);
        const done = inside.filter((t) => t.done).length;
        return {
          id: sprint.id,
          title: `${sprint.name} · ${sprint.projects?.name ?? "Project"}`,
          detail: `${done} of ${inside.length} done · ends ${formatDate(sprint.ends_on)}`,
          href: `${base(s)}/projects/${sprint.projects?.key}/sprints`,
          progress: { done, total: inside.length },
        };
      }),
    };
  },
  workload: async (s) => {
    const counts = new Map<string, number>();
    for (const task of open(await tasks(s))) for (const id of task.assigneeIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, ROWS);
    const names = await getNames(top.map(([id]) => id));
    return {
      title: "Open tasks per person",
      empty: "No open tasks are assigned.",
      rows: top.map(([id, n]) => ({ id, title: names.get(id) ?? "Former member", detail: `${n} open task${n === 1 ? "" : "s"}` })),
    };
  },
  myTeams: async (s) => {
    const { mine: teams } = await getTeamsOverview(s.org.id, s.userId);
    return {
      title: "My teams",
      href: `${base(s)}/teams`,
      empty: "You aren't in a team yet.",
      rows: teams.slice(0, ROWS).map((t) => ({
        id: t.id,
        title: t.name,
        detail: `${t.team_members.length} member${t.team_members.length === 1 ? "" : "s"}`,
        href: `${base(s)}/teams/${t.id}`,
      })),
    };
  },
  recentMembers: async (s) => {
    const members = (await getMembers(s.org.id)).slice(0, ROWS);
    const tz = await zone(s);
    const names = await getNames(members.map((m) => m.userId));
    return {
      title: "Newest members",
      href: `${base(s)}/people`,
      empty: "No members yet.",
      rows: members.map((m) => ({ id: m.userId, title: names.get(m.userId) ?? "Member", detail: `${m.roles || "No role"} · joined ${formatDate(m.joinedAt, tz)}` })),
    };
  },
  invitations: async (s) => {
    const tz = await zone(s);
    return {
    title: "Invitations waiting",
    href: `${base(s)}/people`,
    empty: "Everyone invited has joined.",
    rows: (await getPendingInvitations(s.org.id)).slice(0, ROWS).map((i) => ({ id: i.id, title: i.email, detail: `Expires ${formatDate(i.expires_at, tz)}` })),
    };
  },
  pendingLeave: async (s) => ({
    title: "Leave to decide",
    href: `${base(s)}/hr/leave`,
    empty: "No requests are waiting.",
    rows: (await getLeave(s.org.id)).pending.slice(0, ROWS).map((r) => ({
      id: r.id,
      title: r.name,
      detail: `${formatDate(r.starts_on)} to ${formatDate(r.ends_on)} · ${Number(r.days)} day${Number(r.days) === 1 ? "" : "s"}`,
      href: `${base(s)}/hr/leave`,
    })),
  }),
  awayToday: async (s) => ({
    title: "Away today",
    empty: "Nobody is on leave today.",
    rows: (await getLeave(s.org.id)).away.slice(0, ROWS).map((r) => ({ id: r.id, title: r.name, detail: `Back after ${formatDate(r.ends_on)}` })),
  }),
  reviews: async (s) => ({
    title: "Reviews in progress",
    href: `${base(s)}/hr/reviews`,
    empty: "No review is open.",
    rows: (await getOpenReviews(s.org.id)).slice(0, ROWS).map((r) => ({
      id: r.id,
      title: r.name,
      detail: `${r.cycle} · ${r.status.replace(/_/g, " ")}`,
      href: `${base(s)}/hr/reviews/${r.id}`,
    })),
  }),
  holidays: async (s) => ({
    title: "Upcoming holidays",
    empty: "None scheduled.",
    rows: (await getUpcomingHolidays(s.org.id)).slice(0, ROWS).map((h) => ({ id: h.id, title: h.name, detail: formatDate(h.holiday_date) })),
  }),
  expenses: async (s) => ({
    title: "Expenses waiting for approval",
    empty: "No claims are waiting. Finance screens aren't built yet.",
    rows: (await getFinance(s.org.id)).awaiting.slice(0, ROWS).map((e) => ({ id: e.id, title: e.title, detail: `${e.currency} ${Number(e.amount).toLocaleString("en-GB")} · ${formatDate(e.expense_date)}` })),
  }),
} satisfies Record<string, (scope: Scope) => Promise<Panel>>;
