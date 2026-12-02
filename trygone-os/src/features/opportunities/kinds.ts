// What each kind of listing is, which facts it has and what an applicant is
// asked. This one file drives the creation form, the validation of both forms,
// the public API (GET /api/v1/schema and the `application` part of every
// listing) and the labels in the applications list. To change how a kind
// behaves, change it here.
//
// Safe to import from the browser: no secrets, no server code.

export const LISTING_KINDS = ["career", "internship", "opportunity", "program", "workshop"] as const;
export type ListingKind = (typeof LISTING_KINDS)[number];

export const isListingKind = (value: unknown): value is ListingKind =>
  typeof value === "string" && (LISTING_KINDS as readonly string[]).includes(value);

export type FieldType =
  | "text"
  | "textarea"
  | "email"
  | "tel"
  | "url"
  | "number"
  | "year"
  | "date"
  | "select"
  | "checkbox"
  | "list";

export type Option = { value: string; label: string };

export type Field = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  options?: Option[];
  /** Text: length. Number: value. */
  min?: number;
  max?: number;
  /** Starting value in the creation form. */
  default?: string;
};

// ---------------------------------------------------------------------------
// Listing facts
// ---------------------------------------------------------------------------

/** Keys stored as their own columns. Everything else in `details`. */
export const COLUMN_FIELDS = [
  "department",
  "employment_type",
  "arrangement",
  "location",
  "duration",
  "commitment",
  "requirements_short",
  "responsibilities",
  "requirements",
  "nice_to_have",
  "outcomes",
  "starts_on",
  "apply_by",
  "seats",
] as const;
export const DETAIL_FIELDS = ["time", "format", "topic", "facilitator", "category", "completion_criteria"] as const;

export const ARRANGEMENTS: Option[] = ["Remote", "Hybrid", "On-site"].map((v) => ({ value: v, label: v }));
const FORMATS: Option[] = ["Online", "In person", "Hybrid"].map((v) => ({ value: v, label: v }));

const f = (field: Field): Field => field;

const department = f({ key: "department", label: "Department", type: "text", placeholder: "Engineering", max: 80 });
const arrangement = f({ key: "arrangement", label: "Work arrangement", type: "select", options: ARRANGEMENTS });
const location = (hint?: string) => f({ key: "location", label: "Location", type: "text", max: 160, hint });
const duration = (placeholder: string, required = false) =>
  f({ key: "duration", label: "Duration", type: "text", placeholder, max: 80, required });
const applyBy = f({
  key: "apply_by",
  label: "Apply by",
  type: "date",
  hint: "Applications close after this day. Leave empty to keep them open until you close them.",
});
const requirementsShort = f({
  key: "requirements_short",
  label: "Requirements in one line",
  type: "text",
  max: 240,
  placeholder: "HTML, CSS, JavaScript; some React",
  hint: "Shown in compact lists.",
});

export type KindConfig = {
  label: string;
  plural: string;
  /** What the person sends. */
  noun: "application" | "registration";
  /** The title of the people list, "Applicants" or "Registrations". */
  people: string;
  description: string;
  /** Fields in the creation form, in order, beyond title, summary and status. */
  listing: Field[];
  /** What the applicant is asked. fullName, email and phone are stored on the application itself. */
  application: Field[];
  resume: "required" | "optional" | "none";
  /** How the statuses read for this kind. */
  statusLabels: Record<ApplicationStatus, string>;
};

export const APPLICATION_STATUSES = ["new", "reviewing", "shortlisted", "accepted", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

const hiringStatuses: Record<ApplicationStatus, string> = {
  new: "New",
  reviewing: "In review",
  shortlisted: "Shortlisted",
  accepted: "Accepted",
  rejected: "Declined",
};
const registrationStatuses: Record<ApplicationStatus, string> = {
  new: "Registered",
  reviewing: "Waitlisted",
  shortlisted: "Reminded",
  accepted: "Confirmed",
  rejected: "Cancelled",
};

const person: Field[] = [
  { key: "fullName", label: "Full name", type: "text", required: true, min: 2, max: 120 },
  { key: "email", label: "Email", type: "email", required: true },
  { key: "phone", label: "Phone", type: "tel", max: 40 },
];
const links: Field[] = [
  { key: "portfolioUrl", label: "Portfolio or GitHub", type: "url", placeholder: "https://" },
  { key: "linkedinUrl", label: "LinkedIn", type: "url", placeholder: "https://linkedin.com/in/…" },
];
const consent: Field = {
  key: "consent",
  label: "I confirm the information above is accurate and my own.",
  type: "checkbox",
  required: true,
};
const education = (required: boolean): Field[] => [
  { key: "institution", label: "Institution", type: "text", required, min: 2, max: 160 },
  { key: "degree", label: "Degree or field of study", type: "text", required, min: 2, max: 160 },
  {
    key: "graduationYear",
    label: "Graduation year",
    type: "year",
    required,
    hint: "Expected or completed",
  },
];
const skills = (required: boolean): Field => ({
  key: "skills",
  label: "Skills",
  type: "text",
  required,
  min: 3,
  max: 400,
  hint: "Separate with commas, e.g. React, Figma, SQL",
});
const experience = (label: string, hint: string): Field => ({
  key: "experience",
  label,
  type: "textarea",
  required: true,
  min: 40,
  max: 2000,
  hint,
});

export const KIND_CONFIG: Record<ListingKind, KindConfig> = {
  career: {
    label: "Career",
    plural: "Careers",
    noun: "application",
    people: "Applicants",
    description: "A role on the team.",
    listing: [
      department,
      { key: "employment_type", label: "Type of role", type: "text", default: "Team role", max: 80 },
      arrangement,
      location("City or country, if it matters."),
      f({ key: "commitment", label: "Commitment", type: "text", placeholder: "Part-time, 20 hrs / week", max: 80 }),
      requirementsShort,
      f({ key: "responsibilities", label: "What you'll do", type: "list" }),
      f({ key: "requirements", label: "What we're looking for", type: "list" }),
      f({ key: "nice_to_have", label: "Nice to have", type: "list" }),
      f({ key: "outcomes", label: "What you'll gain", type: "list" }),
      applyBy,
    ],
    application: [
      ...person,
      { key: "city", label: "City / country", type: "text", required: true, min: 2, max: 120 },
      ...education(false),
      skills(true),
      experience("Why this role, and relevant experience", "Tell us about something you built, designed, wrote or fixed — and what you learned."),
      ...links,
      consent,
    ],
    resume: "required",
    statusLabels: hiringStatuses,
  },
  internship: {
    label: "Internship",
    plural: "Internships",
    noun: "application",
    people: "Applicants",
    description: "A fixed-length placement for someone starting out.",
    listing: [
      department,
      { key: "employment_type", label: "Type", type: "text", default: "Internship", max: 80 },
      arrangement,
      location(),
      duration("12 weeks", true),
      f({ key: "commitment", label: "Weekly commitment", type: "text", placeholder: "20 hrs / week", max: 80 }),
      requirementsShort,
      f({ key: "responsibilities", label: "What you'll do", type: "list" }),
      f({ key: "requirements", label: "What we're looking for", type: "list" }),
      f({ key: "nice_to_have", label: "Nice to have", type: "list" }),
      f({ key: "outcomes", label: "What you'll leave with", type: "list" }),
      f({ key: "starts_on", label: "Starts on", type: "date" }),
      applyBy,
    ],
    application: [
      ...person,
      { key: "city", label: "City / country", type: "text", required: true, min: 2, max: 120 },
      ...education(true),
      skills(true),
      experience("Relevant experience", "Coursework, side projects and volunteering all count."),
      ...links,
      consent,
    ],
    resume: "required",
    statusLabels: hiringStatuses,
  },
  opportunity: {
    label: "Opportunity",
    plural: "Opportunities",
    noun: "application",
    people: "Applicants",
    description: "Project-based work, volunteering, fellowships and everything in between.",
    listing: [
      department,
      { key: "employment_type", label: "Type", type: "text", default: "Project-based", max: 80 },
      arrangement,
      location(),
      duration("6 weeks"),
      f({ key: "commitment", label: "Commitment", type: "text", placeholder: "10 hrs / week", max: 80 }),
      requirementsShort,
      f({ key: "responsibilities", label: "What you'll do", type: "list" }),
      f({ key: "requirements", label: "What we're looking for", type: "list" }),
      f({ key: "nice_to_have", label: "Nice to have", type: "list" }),
      f({ key: "outcomes", label: "What you'll leave with", type: "list" }),
      f({ key: "starts_on", label: "Starts on", type: "date" }),
      applyBy,
    ],
    application: [
      ...person,
      { key: "city", label: "City / country", type: "text", required: true, min: 2, max: 120 },
      ...education(false),
      skills(true),
      experience("Relevant experience", "Tell us what you would bring to this."),
      ...links,
      consent,
    ],
    resume: "optional",
    statusLabels: hiringStatuses,
  },
  program: {
    label: "Program",
    plural: "Programs",
    noun: "application",
    people: "Applicants",
    description: "A structured path with a start date, outcomes and completion criteria.",
    listing: [
      { key: "category", label: "Category", type: "text", placeholder: "Learning, Experience, Assessment…", max: 80 },
      duration("6 weeks", true),
      { key: "format", label: "Format", type: "text", placeholder: "Online · weekly workshops + mentor check-ins", max: 160 },
      arrangement,
      location(),
      f({ key: "starts_on", label: "Intake starts on", type: "date" }),
      f({ key: "seats", label: "Places", type: "number", min: 1, max: 100000, hint: "Leave empty for no limit." }),
      f({ key: "responsibilities", label: "How it works", type: "list" }),
      f({ key: "requirements", label: "Who it's for", type: "list" }),
      f({ key: "outcomes", label: "Outcomes", type: "list" }),
      { key: "completion_criteria", label: "To complete", type: "text", max: 300, placeholder: "Attend 5 of 6 sessions and submit the final project." },
      applyBy,
    ],
    application: [
      ...person,
      { key: "city", label: "City / country", type: "text", required: true, min: 2, max: 120 },
      ...education(false),
      experience("Why do you want to join?", "A few sentences about your goals and where you are now."),
      ...links,
      consent,
    ],
    resume: "optional",
    statusLabels: hiringStatuses,
  },
  workshop: {
    label: "Workshop",
    plural: "Workshops",
    noun: "registration",
    people: "Registrations",
    description: "A dated session people register for. It closes by itself once it has been held.",
    listing: [
      { key: "starts_on", label: "Date", type: "date", required: true },
      { key: "time", label: "Time", type: "text", placeholder: "16:00 – 18:00", max: 60 },
      duration("2 hours"),
      { key: "format", label: "Format", type: "select", options: FORMATS, default: "Online" },
      location("Venue or meeting place. Share a join link with people after they register."),
      { key: "topic", label: "Topic", type: "text", placeholder: "Engineering practice", max: 80 },
      { key: "facilitator", label: "Facilitator", type: "text", max: 120 },
      f({ key: "seats", label: "Seats", type: "number", min: 1, max: 100000, hint: "Registration closes when they run out. Leave empty for no limit." }),
      f({ key: "outcomes", label: "What people will learn", type: "list" }),
    ],
    application: [
      ...person,
      {
        key: "level",
        label: "Your experience with the topic",
        type: "select",
        required: true,
        options: [
          { value: "new", label: "New to this" },
          { value: "some", label: "Some experience" },
          { value: "confident", label: "Fairly confident" },
        ],
      },
    ],
    resume: "none",
    statusLabels: registrationStatuses,
  },
};

export const kindLabel = (kind: string) => (isListingKind(kind) ? KIND_CONFIG[kind].label : kind);
export const statusLabel = (kind: string, status: string) =>
  isListingKind(kind) ? (KIND_CONFIG[kind].statusLabels[status as ApplicationStatus] ?? status) : status;

export const LISTING_STATUSES = { draft: "Draft", published: "Published", archived: "Archived" } as const;
export const AVAILABILITIES = { open: "Open", opening_soon: "Opening soon", closed: "Closed" } as const;

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
export const MAX_RESUME_BYTES = 4 * 1024 * 1024;
export const RESUME_TYPES = [".pdf", ".doc", ".docx"] as const;
