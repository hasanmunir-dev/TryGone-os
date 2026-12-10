// The letters that come ready made. TryGone's two built-in templates are the
// first two; all of them can be copied, changed and saved as a template.

import type { Block, FieldSettings, LetterDocument, Theme } from "./letter-model";
import type { DocumentType } from "./sections";

type Draft = Block extends infer B ? (B extends Block ? Omit<B, "id" | "shown"> : never) : never;

const heading = (text: string, when?: string): Draft => ({ type: "heading", level: 2, text, when });
const title = (text: string): Draft => ({ type: "heading", level: 1, text });
const text = (value: string, when?: string): Draft => ({ type: "text", text: value, when });
const details = (rows: string[][]): Draft => ({ type: "table", header: false, hideEmpty: true, rows });
const REFERENCE: Draft = { type: "reference", left: "Date: **{{date}}**", right: "Reference: **{{document_id}}**" };

const SIGNATORY = { image: "signature", name: "{{signatory_name}}", caption: "{{signatory_title}}, {{organization_name}}" };

const SIGNING: Record<string, FieldSettings> = {
  signatory_name: { label: "Signatory name", required: true },
  signatory_title: { label: "Signatory title", default: "Director / CEO" },
};

const ORGANIZATION: Record<string, FieldSettings> = {
  organization_name: { label: "Organization name", required: true },
  organization_website: { label: "Website" },
};

function build(theme: Theme, fields: Record<string, FieldSettings>, blocks: Draft[]): LetterDocument {
  return {
    version: 1,
    theme,
    contact: "{{organization_website}}",
    footer: { left: "{{organization_name}}", right: "Verify this letter with reference {{document_id}}" },
    fields: { ...fields, ...SIGNING, ...ORGANIZATION },
    blocks: blocks.map((b, i) => ({ ...b, id: `b${i + 1}`, shown: true }) as Block),
  };
}

const offer = (theme: Theme) =>
  build(
    theme,
    {
      position: { label: "Position", required: true },
      start_date: { label: "Start date", required: true },
      employment_type: { label: "Engagement type", default: "Full-time", required: true },
      date: { label: "Letter date", required: true },
      compensation: { label: "Salary or stipend" },
      department: { label: "Department" },
      duration: { label: "Duration" },
      location: { label: "Work location" },
      reporting_to: { label: "Reporting to" },
      probation: { label: "Probation period" },
      response_by: { label: "Reply by" },
      additional_terms: { label: "Additional terms", long: true },
    },
    [
      REFERENCE,
      title("Offer Letter"),
      text("**Dear {{recipient_name}},**"),
      text(
        "We are pleased to offer you the position of **{{position}}** at **{{organization_name}}**. We were impressed by your background and believe you will make a valuable addition to our team. The main terms of this offer are set out below.",
      ),
      details([
        ["Position", "{{position}}"],
        ["Department", "{{department}}"],
        ["Engagement type", "{{employment_type}}"],
        ["Start date", "{{start_date}}"],
        ["Duration", "{{duration}}"],
        ["Work location", "{{location}}"],
        ["Reporting to", "{{reporting_to}}"],
        ["Salary or stipend", "{{compensation}}"],
        ["Probation period", "{{probation}}"],
      ]),
      heading("Additional terms", "additional_terms"),
      text("{{additional_terms}}", "additional_terms"),
      text(
        "This offer is subject to your agreement to follow the policies of {{organization_name}}, including keeping company and client information confidential.",
      ),
      text("Please confirm your acceptance by signing and returning a copy of this letter."),
      text("We would like your reply by **{{response_by}}**.", "response_by"),
      text("We look forward to welcoming you."),
      {
        type: "signatures",
        columns: [SIGNATORY, { image: "", name: "{{recipient_name}}", caption: "Accepted: signature and date" }],
      },
    ],
  );

const experience = (theme: Theme) =>
  build(
    theme,
    {
      position: { label: "Position", required: true },
      start_date: { label: "Start date", required: true },
      end_date: { label: "Last working day", required: true },
      date: { label: "Letter date", required: true },
      department: { label: "Department" },
      employment_type: { label: "Engagement type" },
      responsibilities: { label: "Responsibilities", long: true },
      remarks: {
        label: "Remarks",
        long: true,
        default:
          "During this time they showed professionalism, dedication and a strong willingness to learn, and worked well with the team.",
      },
    },
    [
      REFERENCE,
      title("Experience Letter"),
      text("**To whom it may concern,**"),
      text(
        "This is to certify that **{{recipient_name}}** worked with **{{organization_name}}** as **{{position}}** from {{start_date}} to {{end_date}}.",
      ),
      details([
        ["Name", "{{recipient_name}}"],
        ["Member ID", "{{member_id}}"],
        ["Position", "{{position}}"],
        ["Department", "{{department}}"],
        ["Engagement type", "{{employment_type}}"],
        ["Period", "{{start_date}} to {{end_date}}"],
      ]),
      heading("Responsibilities", "responsibilities"),
      text("{{responsibilities}}", "responsibilities"),
      text("{{remarks}}", "remarks"),
      text(
        "We thank {{recipient_name}} for their contribution to {{organization_name}} and wish them every success in their future endeavours.",
      ),
      { type: "signatures", columns: [SIGNATORY] },
    ],
  );

const detailedOffer = (theme: Theme): LetterDocument => ({
  ...build(
    theme,
    {
      date: { label: "Letter date", required: true },
      father_name: { label: "Father's name" },
      cnic_number: { label: "CNIC No." },
      contact_number: { label: "Contact number" },
      email_address: { label: "Email address" },
      residential_address: { label: "Residential address", long: true },
      position: { label: "Designation", required: true },
      department: { label: "Department" },
      employment_type: { label: "Employment type", default: "Full-time" },
      employment_status: { label: "Employment status", default: "Probation" },
      reporting_to: { label: "Reporting manager" },
      location: { label: "Work location" },
      start_date: { label: "Joining date", required: true },
      working_days: { label: "Working days", default: "Monday to Friday" },
      working_hours: { label: "Working hours" },
      basic_salary: { label: "Basic salary (PKR)" },
      house_rent_allowance: { label: "House rent allowance (PKR)" },
      medical_allowance: { label: "Medical allowance (PKR)" },
      other_allowances: { label: "Other allowances (PKR)" },
      gross_salary: { label: "Gross monthly salary (PKR)" },
      probation: { label: "Probation period", default: "3 months" },
      notice_period: { label: "Notice period", default: "one month's" },
      organization_address: { label: "Company address", long: true },
      organization_email: { label: "Official email" },
    },
    [
      REFERENCE,
      title("Employment Offer Letter"),
      text("**To,**"),
      details([
        ["Candidate name", "{{recipient_name}}"],
        ["Father's name", "{{father_name}}"],
        ["CNIC No.", "{{cnic_number}}"],
        ["Contact number", "{{contact_number}}"],
        ["Email address", "{{email_address}}"],
        ["Residential address", "{{residential_address}}"],
      ]),
      text("**Subject: Employment Offer – {{position}}**"),
      text("Dear {{recipient_first_name}},"),
      text(
        "We are pleased to offer you employment at **{{organization_name}}** for the position of **{{position}}** in our **{{department}} Department**, subject to the terms and conditions outlined below.",
      ),
      heading("1. Employment details"),
      {
        type: "table",
        header: true,
        hideEmpty: true,
        rows: [
          ["Particular", "Details"],
          ["Designation", "{{position}}"],
          ["Department", "{{department}}"],
          ["Employment type", "{{employment_type}}"],
          ["Employment status", "{{employment_status}}"],
          ["Reporting manager", "{{reporting_to}}"],
          ["Work location", "{{location}}"],
          ["Joining date", "{{start_date}}"],
          ["Working days", "{{working_days}}"],
          ["Working hours", "{{working_hours}}"],
        ],
      },
      heading("2. Compensation and benefits"),
      text("Your compensation package will be structured as follows:"),
      {
        type: "table",
        header: true,
        hideEmpty: true,
        rows: [
          ["Compensation component", "Amount (PKR)"],
          ["Basic salary", "{{basic_salary}}"],
          ["House rent allowance", "{{house_rent_allowance}}"],
          ["Medical allowance", "{{medical_allowance}}"],
          ["Other allowances", "{{other_allowances}}"],
          ["**Gross monthly salary**", "**{{gross_salary}}**"],
        ],
      },
      text(
        "- Salary will be paid monthly through bank transfer or another approved payment method.\n- Applicable taxes and statutory deductions will be made in accordance with Pakistani law.\n- Any additional benefits will be governed by company policy.",
      ),
      heading("3. Probation period"),
      text(
        "Your employment will initially be subject to a probation period of **{{probation}}** commencing from your joining date.\n\nDuring this period, your performance, technical capabilities, professional conduct, and overall suitability for the position will be evaluated.\n\nConfirmation of employment will be communicated to you in writing upon successful completion of probation.",
      ),
      heading("4. Roles and responsibilities"),
      text(
        "As {{position}}, your responsibilities may include:\n\n- Installation, configuration, and maintenance of network infrastructure.\n- Network monitoring, troubleshooting, and performance optimization.\n- Implementation and maintenance of network security controls.\n- Monitoring security incidents, vulnerabilities, and potential threats.\n- Firewall configuration, access control, and security policy implementation.\n- Supporting cybersecurity assessments, audits, and incident response.\n- Maintaining technical documentation, network diagrams, and security reports.\n- Ensuring compliance with company security policies and procedures.\n- Performing other relevant duties assigned by your reporting manager.",
      ),
      heading("5. Confidentiality and information security"),
      text(
        "Due to the nature of your position, you may have access to confidential company information, network configurations, credentials, client information, security reports, and other sensitive technical data.\n\nYou agree to:\n\n- Maintain strict confidentiality of company and client information.\n- Never disclose passwords, credentials, network configurations, or security-related information to unauthorized individuals.\n- Access company systems and client infrastructure only with proper authorization.\n- Follow all applicable cybersecurity policies, access control procedures, and data protection requirements.\n- Immediately report suspected security incidents, unauthorized access, or data breaches.\n- Not copy, transfer, or disclose confidential information without written authorization.\n\nThese obligations will continue to apply after the termination of your employment.",
      ),
      heading("6. Company assets and intellectual property"),
      text(
        "All equipment, documents, credentials, software, technical configurations, and other resources provided by the company shall remain company property.\n\nAny work, documentation, configurations, scripts, reports, or other deliverables created within the scope of your employment shall be subject to the company's applicable intellectual property policies and agreements.\n\nAll company assets must be returned upon resignation or termination of employment.",
      ),
      heading("7. Working hours and leave"),
      text(
        "You will be required to follow the company's working schedule and attendance policies.\n\nAnnual, casual, sick, and other applicable leaves will be provided in accordance with company policy and applicable Pakistani labour laws.\n\nAny overtime, weekend work, or emergency support requirements will be handled in accordance with applicable company policies and legal requirements.",
      ),
      heading("8. Termination and notice period"),
      text(
        "Either party may terminate the employment relationship by providing **{{notice_period}} written notice**, subject to applicable law and the terms of employment.\n\nThe company reserves the right to take appropriate disciplinary action in cases of misconduct, negligence, unauthorized access, breach of confidentiality, or violation of company policies, following applicable procedures and law.",
      ),
      heading("9. General terms and conditions"),
      text(
        "- You are expected to maintain professional conduct and comply with company policies.\n- You must provide accurate personal and educational information.\n- Any material misrepresentation or falsification of documents may result in appropriate disciplinary action.\n- You must not engage in unauthorized activities involving company or client networks and systems.\n- Any amendments to this offer will be communicated in writing by the company.",
      ),
      heading("10. Acceptance of offer"),
      text(
        "We welcome you to {{organization_name}} and look forward to your contributions to our {{department}} team.\n\nPlease sign and return a copy of this letter as confirmation of your acceptance of the offer.\n\nWe wish you success in your professional journey with us.\n\n**For and on behalf of {{organization_name}}**",
      ),
      {
        type: "signatures",
        columns: [
          { image: "signature", name: "{{signatory_name}}", caption: "{{signatory_title}} · Authorized signatory" },
          { image: "", name: "", caption: "Company stamp and date" },
        ],
      },
      { type: "divider" },
      heading("Employee acceptance"),
      text(
        "I, **{{recipient_name}}**, holding CNIC No. **{{cnic_number}}**, hereby accept the employment offer and agree to the terms and conditions mentioned in this letter.\n\nI confirm that the information and documents provided by me are accurate and complete.",
      ),
      { type: "signatures", columns: [{ image: "", name: "{{recipient_name}}", caption: "Employee signature and date" }] },
    ],
  ),
  contact: "{{organization_address}}\n{{organization_email}}\n{{organization_website}}",
});

const blank = (theme: Theme) =>
  build(theme, { date: { label: "Letter date", required: true } }, [
    REFERENCE,
    title("Letter"),
    text("**Dear {{recipient_name}},**"),
    text("Write your letter here."),
    { type: "signatures", columns: [SIGNATORY] },
  ]);

export const STARTERS: { key: string; name: string; type: DocumentType; make: (theme: Theme) => LetterDocument }[] = [
  { key: "offer", name: "Offer letter", type: "offer_letter", make: offer },
  { key: "detailed-offer", name: "Detailed employment offer", type: "offer_letter", make: detailedOffer },
  { key: "experience", name: "Experience letter", type: "experience_letter", make: experience },
  { key: "blank-offer", name: "Blank offer letter", type: "offer_letter", make: blank },
  { key: "blank-experience", name: "Blank experience letter", type: "experience_letter", make: blank },
];

/** TryGone's own templates, which only the TryGone organization has. */
export const BUILTIN_LETTERS: Record<string, LetterDocument> = {
  "trygone-offer-letter": offer("trygone"),
  "trygone-experience-letter": experience("trygone"),
};
