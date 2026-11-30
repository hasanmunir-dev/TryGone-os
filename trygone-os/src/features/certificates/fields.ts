// Every piece of wording on a certificate. Shared by the generator (browser),
// the Server Action that records it, and the renderer.

export type FieldKey =
  | "heading"
  | "presentedLine"
  | "achievementLine"
  | "programName"
  | "message"
  | "dateLabel"
  | "date"
  | "idLabel"
  | "sig1Name"
  | "sig1Role"
  | "sig2Name"
  | "sig2Role"
  | "badge"
  | "spine"
  | "issuedBy"
  | "website"
  | "footnote";

export type CertificateWording = Record<FieldKey, string>;

export type FieldInfo = {
  key: FieldKey;
  label: string;
  max: number;
  /** Where the generator shows it. */
  group: "main" | "signature" | "more";
  required?: boolean;
  multiline?: boolean;
};

export const FIELDS: FieldInfo[] = [
  { key: "programName", label: "Program or course name", max: 120, group: "main", required: true },
  { key: "date", label: "Date of completion", max: 60, group: "main", required: true },
  { key: "heading", label: "Heading", max: 60, group: "main", required: true },
  { key: "message", label: "Appreciation message", max: 260, group: "main", multiline: true },
  { key: "sig1Name", label: "Left signatory name", max: 60, group: "signature" },
  { key: "sig1Role", label: "Left signatory title", max: 60, group: "signature" },
  { key: "sig2Name", label: "Right signatory name", max: 60, group: "signature" },
  { key: "sig2Role", label: "Right signatory title", max: 60, group: "signature" },
  { key: "presentedLine", label: "Line above the name", max: 120, group: "more" },
  { key: "achievementLine", label: "Line above the program", max: 120, group: "more" },
  { key: "dateLabel", label: "Date label", max: 40, group: "more" },
  { key: "idLabel", label: "Certificate ID label", max: 40, group: "more" },
  { key: "badge", label: "Top right tag", max: 60, group: "more" },
  { key: "spine", label: "Left band text", max: 90, group: "more" },
  { key: "issuedBy", label: "Bottom left text", max: 60, group: "more" },
  { key: "website", label: "Website", max: 60, group: "more" },
  { key: "footnote", label: "Bottom right text", max: 60, group: "more" },
];

export const MAX_NAME = 80;

export function defaultWording(org: { name: string; website: string | null }, today: string): CertificateWording {
  return {
    heading: "Certificate of Completion",
    presentedLine: "This certificate is proudly presented to",
    achievementLine: "In recognition of successfully completing",
    programName: "",
    message: "Your dedication, commitment and contribution are sincerely appreciated.",
    dateLabel: "Date of Completion:",
    date: today,
    idLabel: "Certificate ID:",
    sig1Name: "",
    sig1Role: "Program Coordinator",
    sig2Name: "",
    sig2Role: "Director / CEO",
    badge: "Verified Executive Record",
    spine: `Official Credential · ${org.name}`.slice(0, 90),
    issuedBy: `Issued by ${org.name}`.slice(0, 60),
    website: (org.website ?? "").replace(/^https?:\/\//i, "").replace(/\/+$/, "").slice(0, 60),
    footnote: "A4 Archival Credential",
  };
}

/** "Name - member ID - certificate ID", safe as a file name. */
export function certificateFileName(name: string, memberNumber: number | null, code: string) {
  const parts = [name, memberNumber === null ? "" : String(memberNumber), code].filter(Boolean);
  return parts
    .join(" - ")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A certificate ID as typed by a person: spaces and case don't matter. */
export const normalizeCode = (code: string) => code.replace(/\s+/g, "").toUpperCase();
export const CODE_PATTERN = /^TG-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;
