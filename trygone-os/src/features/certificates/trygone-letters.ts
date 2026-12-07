// TryGone's offer letter and experience letter (A4 portrait). Only the TryGone
// organization has the templates that use them. They are ordinary HTML
// templates with {{variables}}, drawn the same way as uploaded ones.
//
// Every sentence, heading and label is a variable too, so the text can be
// changed while generating. Text may use other values, such as {{position}}.
//
// data-if="name" keeps an element only when that value is filled in;
// data-unless="name" only when it is empty; data-emphasis sets the values used
// inside the text in bold.

import type { TemplateVariable, VariableType } from "./template-model";

const STYLE = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 794px; height: 1123px; background: #fdfcf9; color: #1c2822;
         font-family: "Plus Jakarta Sans", sans-serif; font-size: 12.5px; line-height: 1.65; }
  .sheet { position: relative; display: flex; flex-direction: column; width: 794px; height: 1123px;
           padding: 52px 64px 40px 82px; }
  .band { position: absolute; left: 0; top: 0; bottom: 0; width: 22px; background: #315b45; }
  .band i { position: absolute; left: 0; top: 52px; width: 22px; height: 46px; background: #c47759; }
  header { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px;
           padding-bottom: 14px; border-bottom: 1.5px solid #315b45; }
  .logo { display: block; height: 42px; max-width: 220px; object-fit: contain; object-position: left center; }
  .wordmark { font-size: 20px; font-weight: 700; letter-spacing: 5px; text-transform: uppercase; color: #315b45; }
  .contact { text-align: right; font-size: 10.5px; line-height: 1.5; color: #52635a; }
  .contact strong { display: block; color: #315b45; letter-spacing: 1px; text-transform: uppercase; }
  .meta { display: flex; justify-content: space-between; gap: 24px; margin-top: 20px; font-size: 11px; color: #52635a; }
  .meta b { color: #1c2822; font-weight: 600; }
  .mono { font-family: Consolas, Menlo, monospace; }
  h1 { margin-top: 26px; font-family: "Cormorant Garamond", serif; font-size: 34px; font-weight: 600;
       line-height: 1.1; letter-spacing: 3px; text-transform: uppercase; color: #315b45; }
  .rule { width: 52px; height: 2.5px; margin-top: 10px; background: #c47759; }
  p { margin-top: 12px; }
  .greeting { margin-top: 20px; font-weight: 600; }
  strong { font-weight: 600; }
  table { width: 100%; margin-top: 16px; border-collapse: collapse; border-top: 1px solid #315b45; }
  th, td { padding: 6px 0; border-bottom: 1px solid rgba(49, 91, 69, 0.18); text-align: left; vertical-align: top; }
  th { width: 190px; font-size: 10px; font-weight: 600; letter-spacing: 1.4px; text-transform: uppercase;
       color: #52635a; padding-top: 8px; }
  h2 { margin-top: 18px; font-size: 10px; font-weight: 600; letter-spacing: 1.6px; text-transform: uppercase; color: #315b45; }
  h2 + p { margin-top: 4px; }
  .signing { display: flex; justify-content: space-between; align-items: flex-end; gap: 40px; margin-top: auto; padding-top: 22px; }
  .column { width: 250px; }
  .signature { display: block; height: 52px; max-width: 220px; object-fit: contain; object-position: left bottom; }
  .space { height: 52px; }
  .line { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(49, 91, 69, 0.6); font-size: 11px; color: #52635a; }
  .line strong { display: block; font-size: 12px; color: #1c2822; }
  footer { display: flex; justify-content: space-between; gap: 16px; margin-top: 22px; padding-top: 10px;
           border-top: 1px solid rgba(49, 91, 69, 0.25); font-size: 9px; letter-spacing: 1.2px;
           text-transform: uppercase; color: #52635a; }
`;

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap">
<style>${STYLE}</style>
</head>
<body>
<div class="sheet">
  <div class="band"><i></i></div>
  <header>
    <div>
      <img class="logo" data-if="organization_logo" src="{{organization_logo}}" alt="">
      <div class="wordmark" data-unless="organization_logo">{{organization_name}}</div>
    </div>
    <div class="contact"><strong>{{organization_name}}</strong>{{organization_website}}</div>
  </header>
  <div class="meta">
    <span>{{date_label}} <b>{{date}}</b></span>
    <span>{{reference_label}} <b class="mono">{{document_id}}</b></span>
  </div>
  <h1 data-if="title">{{title}}</h1>
  <div class="rule"></div>
  <p class="greeting" data-if="greeting">{{greeting}}</p>
  <p data-if="introduction" data-emphasis="">{{introduction}}</p>
${body}
  <footer>
    <span>{{organization_name}}</span>
    <span>{{footer_note}}</span>
  </footer>
</div>
</body>
</html>`;

const row = (label: string, value: string, optional = true) =>
  `    <tr${optional ? ` data-if="${value}"` : ""}><th>{{${label}}}</th><td>{{${value}}}</td></tr>`;

const OFFER = page(
  "Offer letter",
  `  <table>
${row("position_label", "position", false)}
${row("department_label", "department")}
${row("employment_type_label", "employment_type")}
${row("start_date_label", "start_date", false)}
${row("duration_label", "duration")}
${row("location_label", "location")}
${row("reporting_to_label", "reporting_to")}
${row("compensation_label", "compensation")}
${row("probation_label", "probation")}
  </table>
  <div data-if="additional_terms"><h2>{{additional_terms_heading}}</h2><p>{{additional_terms}}</p></div>
  <p data-if="conditions">{{conditions}}</p>
  <p><span data-if="acceptance">{{acceptance}}</span>
     <span data-if="response_by" data-emphasis="">{{reply_by_text}}</span></p>
  <p data-if="closing">{{closing}}</p>
  <div class="signing">
    <div class="column">
      <img class="signature" src="{{signature}}" alt="">
      <div class="line"><strong>{{signatory_name}}</strong>{{signatory_title}}, {{organization_name}}</div>
    </div>
    <div class="column">
      <div class="space"></div>
      <div class="line"><strong>{{recipient_name}}</strong>{{acceptance_label}}</div>
    </div>
  </div>`,
);

const EXPERIENCE = page(
  "Experience letter",
  `  <table>
    <tr><th>{{name_label}}</th><td>{{recipient_name}}</td></tr>
${row("member_id_label", "member_id")}
${row("position_label", "position", false)}
${row("department_label", "department")}
${row("employment_type_label", "employment_type")}
${row("period_label", "period", false)}
  </table>
  <div data-if="responsibilities"><h2>{{responsibilities_heading}}</h2><p>{{responsibilities}}</p></div>
  <p data-if="remarks">{{remarks}}</p>
  <p data-if="closing">{{closing}}</p>
  <div class="signing">
    <div class="column">
      <img class="signature" src="{{signature}}" alt="">
      <div class="line"><strong>{{signatory_name}}</strong>{{signatory_title}}, {{organization_name}}</div>
    </div>
  </div>`,
);

const variable = (
  key: string,
  label: string,
  options: Partial<Pick<TemplateVariable, "type" | "default" | "required" | "group">> = {},
): TemplateVariable => ({ key, label, type: "text", default: "", required: false, ...options });

/** A line of the letter's own text. */
const text = (key: string, label: string, value: string, type: VariableType = "text") =>
  variable(key, label, { type, default: value, group: "wording" });
const paragraph = (key: string, label: string, value: string) => text(key, label, value, "long_text");

const SIGNING = [
  variable("signatory_name", "Signatory name", { required: true }),
  variable("signatory_title", "Signatory title", { default: "Director / CEO" }),
  variable("signature", "Signature", { type: "image" }),
];

const ORGANIZATION = [
  variable("organization_name", "Organization name", { required: true }),
  variable("organization_website", "Website"),
];

const FRAME = [
  text("date_label", "Date label", "Date:"),
  text("reference_label", "Reference label", "Reference:"),
  text("footer_note", "Footer line", "Verify this letter with reference {{document_id}}"),
];

export const BUILTIN_LETTERS: Record<string, { html: string; variables: TemplateVariable[] }> = {
  "trygone-offer-letter": {
    html: OFFER,
    variables: [
      variable("position", "Position", { required: true }),
      variable("start_date", "Start date", { required: true }),
      variable("employment_type", "Engagement type", { default: "Full-time", required: true }),
      variable("date", "Letter date", { required: true }),
      variable("compensation", "Salary or stipend"),
      variable("department", "Department"),
      variable("duration", "Duration"),
      variable("location", "Work location"),
      variable("reporting_to", "Reporting to"),
      variable("probation", "Probation period"),
      variable("response_by", "Reply by"),
      variable("additional_terms", "Additional terms", { type: "long_text" }),
      ...SIGNING,
      ...ORGANIZATION,
      text("title", "Title", "Offer Letter"),
      text("greeting", "Greeting", "Dear {{recipient_name}},"),
      paragraph(
        "introduction",
        "Opening paragraph",
        "We are pleased to offer you the position of {{position}} at {{organization_name}}. We were impressed by your background and believe you will make a valuable addition to our team. The main terms of this offer are set out below.",
      ),
      paragraph(
        "conditions",
        "Conditions paragraph",
        "This offer is subject to your agreement to follow the policies of {{organization_name}}, including keeping company and client information confidential.",
      ),
      paragraph("acceptance", "Acceptance request", "Please confirm your acceptance by signing and returning a copy of this letter."),
      text("reply_by_text", "Reply-by sentence", "We would like your reply by {{response_by}}."),
      paragraph("closing", "Closing line", "We look forward to welcoming you."),
      text("acceptance_label", "Under the recipient's signature", "Accepted: signature and date"),
      text("additional_terms_heading", "Additional terms heading", "Additional terms"),
      text("position_label", "Position row", "Position"),
      text("department_label", "Department row", "Department"),
      text("employment_type_label", "Engagement type row", "Engagement type"),
      text("start_date_label", "Start date row", "Start date"),
      text("duration_label", "Duration row", "Duration"),
      text("location_label", "Work location row", "Work location"),
      text("reporting_to_label", "Reporting to row", "Reporting to"),
      text("compensation_label", "Salary row", "Salary or stipend"),
      text("probation_label", "Probation row", "Probation period"),
      ...FRAME,
    ],
  },
  "trygone-experience-letter": {
    html: EXPERIENCE,
    variables: [
      variable("position", "Position", { required: true }),
      variable("start_date", "Start date", { required: true }),
      variable("end_date", "Last working day", { required: true }),
      variable("date", "Letter date", { required: true }),
      variable("department", "Department"),
      variable("employment_type", "Engagement type"),
      variable("responsibilities", "Responsibilities", { type: "long_text" }),
      variable("remarks", "Remarks", {
        type: "long_text",
        default:
          "During this time they showed professionalism, dedication and a strong willingness to learn, and worked well with the team.",
      }),
      ...SIGNING,
      ...ORGANIZATION,
      text("title", "Title", "Experience Letter"),
      text("greeting", "Greeting", "To whom it may concern,"),
      paragraph(
        "introduction",
        "Opening paragraph",
        "This is to certify that {{recipient_name}} worked with {{organization_name}} as {{position}} from {{start_date}} to {{end_date}}.",
      ),
      paragraph(
        "closing",
        "Closing paragraph",
        "We thank {{recipient_name}} for their contribution to {{organization_name}} and wish them every success in their future endeavours.",
      ),
      text("responsibilities_heading", "Responsibilities heading", "Responsibilities"),
      text("name_label", "Name row", "Name"),
      text("member_id_label", "Member ID row", "Member ID"),
      text("position_label", "Position row", "Position"),
      text("department_label", "Department row", "Department"),
      text("employment_type_label", "Engagement type row", "Engagement type"),
      text("period_label", "Period row", "Period"),
      text("period", "Period", "{{start_date}} to {{end_date}}"),
      ...FRAME,
    ],
  },
};
