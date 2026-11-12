// Generates the Supabase Auth email templates in supabase/templates/ from one
// branded layout. Run: node scripts/build-auth-templates.mjs
// Go template variables ({{ .SiteURL }}, {{ .TokenHash }}, {{ .Token }}) are
// filled in by Supabase Auth when it sends through Resend SMTP.
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const outDir = path.join(import.meta.dirname, "..", "supabase", "templates");
mkdirSync(outDir, { recursive: true });

const c = { forest: "#315b45", ivory: "#f7f5ef", paper: "#fffefa", ink: "#252923", muted: "#5f645a", line: "#dedcd4", clay: "#9e5539" };
const sans = "'DM Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const serif = "'DM Serif Display',Georgia,'Times New Roman',serif";

const p = (text, muted = false) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${muted ? c.muted : c.ink}">${text}</p>`;
const button = (href, label) => `
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr><td style="border-radius:6px;background:${c.forest}">
              <a href="${href}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;color:${c.paper};text-decoration:none;border-radius:6px">${label}</a>
            </td></tr></table>`;
const code = (value) =>
  `<p style="margin:4px 0 20px;font-family:'SFMono-Regular',Consolas,monospace;font-size:28px;letter-spacing:6px;color:${c.ink}">${value}</p>`;
const fallbackLink = (href) =>
  p(`If the button doesn't work, paste this link into your browser:<br><a href="${href}" style="color:${c.clay};word-break:break-all">${href}</a>`, true);

function layout({ preview, heading, body }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${heading}</title>
  </head>
  <body style="margin:0;padding:32px 0;background:${c.ivory};font-family:${sans}">
    <span style="display:none;max-height:0;overflow:hidden;opacity:0">${preview}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:0 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
        <tr><td style="padding:0 0 20px;font-family:${serif};font-size:24px;color:${c.forest}">TryGone</td></tr>
        <tr><td style="background:${c.paper};border:1px solid ${c.line};border-radius:8px;padding:32px 32px 28px">
            <h1 style="margin:0 0 16px;font-family:${serif};font-weight:400;font-size:26px;line-height:32px;color:${c.ink}">${heading}</h1>
${body}
        </td></tr>
        <tr><td style="padding:20px 4px 0;font-size:12px;line-height:18px;color:${c.muted}">
          You received this because of activity on your TryGone OS account. If it wasn't you, you can ignore this email.<br>TryGone · TryGone OS
        </td></tr>
      </table>
    </td></tr></table>
  </body>
</html>
`;
}

const confirm = (type, next) => `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=${type}&next=${next}`;

const templates = {
  "confirm-signup.html": layout({
    preview: "Confirm your email to finish creating your account.",
    heading: "Confirm your email",
    body: [
      p("Welcome to TryGone OS. Confirm this address to finish creating your account."),
      button(confirm("email", "/onboarding"), "Confirm email"),
      fallbackLink(confirm("email", "/onboarding")),
    ].join("\n"),
  }),
  "magic-link.html": layout({
    preview: "Your sign-in code: {{ .Token }}",
    heading: "Your sign-in code",
    body: [
      p("Enter this code on the sign-in screen:"),
      code("{{ .Token }}"),
      p("Or sign in with one click:"),
      button(confirm("email", "/"), "Sign in to TryGone OS"),
      p("The code and link expire soon and work once.", true),
    ].join("\n"),
  }),
  "reset-password.html": layout({
    preview: "Choose a new password for TryGone OS.",
    heading: "Reset your password",
    body: [
      p("Someone asked to reset the password for this account. If it was you, choose a new one:"),
      button(confirm("recovery", "/account/reset-password"), "Choose a new password"),
      fallbackLink(confirm("recovery", "/account/reset-password")),
      p("If you didn't ask for this, ignore this email. Your password won't change.", true),
    ].join("\n"),
  }),
  "change-email.html": layout({
    preview: "Confirm your new email address.",
    heading: "Confirm your new email",
    body: [
      p("Confirm that you want to use <strong>{{ .NewEmail }}</strong> for your TryGone OS account instead of {{ .Email }}."),
      button(confirm("email_change", "/account"), "Confirm new email"),
      fallbackLink(confirm("email_change", "/account")),
    ].join("\n"),
  }),
  "reauthentication.html": layout({
    preview: "Your verification code: {{ .Token }}",
    heading: "Confirm it's you",
    body: [p("Enter this code to continue:"), code("{{ .Token }}"), p("If you didn't ask for this, someone may know your password. Change it.", true)].join("\n"),
  }),
};

for (const [file, html] of Object.entries(templates)) {
  writeFileSync(path.join(outDir, file), html);
  console.log("wrote", path.join("supabase/templates", file));
}
