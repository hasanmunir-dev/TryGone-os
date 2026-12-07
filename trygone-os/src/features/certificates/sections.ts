// Certificates and letters share one engine. This is what tells them apart.

import type { Permission } from "@/lib/permissions/keys";

export const DOCUMENT_TYPES = {
  certificate: "Certificate",
  offer_letter: "Offer letter",
  experience_letter: "Experience letter",
} as const;

export type DocumentType = keyof typeof DOCUMENT_TYPES;

export const documentTypeOr = (value: string | null | undefined): DocumentType =>
  value && Object.hasOwn(DOCUMENT_TYPES, value) ? (value as DocumentType) : "certificate";

export type SectionKey = "certificates" | "letters";

export type Section = {
  key: SectionKey;
  types: DocumentType[];
  /** Needed to generate, revoke and see everyone's. */
  issue: Permission;
  /** Any of these may add and change templates. */
  manageTemplates: Permission[];
  title: string;
  noun: string;
  plural: string;
};

export const SECTIONS: Record<SectionKey, Section> = {
  certificates: {
    key: "certificates",
    types: ["certificate"],
    issue: "certificates.issue",
    manageTemplates: ["org.manage"],
    title: "Certificates",
    noun: "certificate",
    plural: "certificates",
  },
  letters: {
    key: "letters",
    types: ["offer_letter", "experience_letter"],
    issue: "hr.manage",
    manageTemplates: ["org.manage", "hr.manage"],
    title: "Letters",
    noun: "letter",
    plural: "letters",
  },
};

export const sectionOf = (type: DocumentType) => (type === "certificate" ? SECTIONS.certificates : SECTIONS.letters);
