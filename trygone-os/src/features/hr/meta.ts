import type { Database } from "@/types/database.types";

export type EmploymentType = Database["public"]["Enums"]["employment_type"];

export const EMPLOYMENT_TYPES: Record<EmploymentType, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  internship: "Internship",
  volunteer: "Volunteer",
};

export const ATTENDANCE_STATUSES = {
  present: "Present",
  remote: "Remote",
  half_day: "Half day",
  absent: "Absent",
  on_leave: "On leave",
  holiday: "Holiday",
} as const;

export const RECORD_KINDS = {
  hire: "Hired",
  promotion: "Promotion",
  transfer: "Transfer",
  compensation: "Compensation change",
  contract_change: "Contract change",
  termination: "End of employment",
  note: "Note",
} as const;

export const SALARY_PERIODS = { monthly: "per month", annual: "per year", hourly: "per hour", stipend: "stipend" } as const;

export const REVIEW_STATUSES = {
  draft: "Draft",
  self_review: "Self review",
  manager_review: "Manager review",
  shared: "Shared",
  closed: "Closed",
} as const;
export type ReviewStatus = keyof typeof REVIEW_STATUSES;

export const LEAVE_STATUS_VARIANT = {
  pending: "outline",
  approved: "default",
  rejected: "destructive",
  cancelled: "secondary",
} as const;

export const label = (record: Record<string, string>, key: string) => record[key] ?? key;

export const options = (record: Record<string, string>) =>
  Object.entries(record).map(([value, text]) => ({ value, label: text }));
