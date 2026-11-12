// Configure Supabase Auth to send through Resend SMTP with the TryGone
// templates, and set the URL configuration. Uses the Supabase Management API.
//
//   SUPABASE_ACCESS_TOKEN=sbp_...      personal access token (supabase.com/dashboard/account/tokens)
//   RESEND_SMTP_KEY=re_...             Resend API key with sending access (used as the SMTP password)
//   (set them in the environment or in .env.local)
//   node scripts/apply-auth-config.mjs --ref <project-ref> --site-url https://app.trygone.com \
//     --sender no-reply@trygone.com [--redirect https://*-trygone.vercel.app/**] [--apply]
//
// Without --apply it prints the change (secrets masked) and exits.
import { readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const many = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));

const ref = opt("ref");
const siteUrl = opt("site-url");
const sender = opt("sender", "no-reply@trygone.com");
const senderName = opt("sender-name", "TryGone");
const apply = args.includes("--apply");

// Secrets come from the environment or, failing that, from .env.local
// (git-ignored), so they never need to be typed on a command line.
const localEnv = (() => {
  try {
    const text = readFileSync(path.join(import.meta.dirname, "..", ".env.local"), "utf8");
    return Object.fromEntries(
      text
        .split(/\r?\n/)
        .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/))
        .filter(Boolean)
        .map((m) => {
          const v = m[2].trim();
          return [m[1], v.startsWith('"') ? v.slice(1, v.indexOf('"', 1)) : v.replace(/\s+#.*$/, "").trim()];
        }),
    );
  } catch {
    return {};
  }
})();
const token = process.env.SUPABASE_ACCESS_TOKEN || localEnv.SUPABASE_ACCESS_TOKEN;
const smtpKey = process.env.RESEND_SMTP_KEY || localEnv.RESEND_SMTP_KEY;

if (!ref || !siteUrl) {
  console.error("usage: node scripts/apply-auth-config.mjs --ref <project-ref> --site-url <url> [--sender addr] [--redirect url]... [--apply]");
  process.exit(1);
}

const dir = path.join(import.meta.dirname, "..", "supabase", "templates");
const tpl = (f) => readFileSync(path.join(dir, f), "utf8");

const redirects = [
  `${siteUrl.replace(/\/$/, "")}/**`,
  "http://localhost:3000/**",
  ...many("redirect"),
];

const body = {
  site_url: siteUrl,
  uri_allow_list: redirects.join(","),
  mailer_autoconfirm: false, // "Confirm email" stays ON

  smtp_host: "smtp.resend.com",
  smtp_port: "465",
  smtp_user: "resend",
  smtp_pass: smtpKey,
  smtp_admin_email: sender,
  smtp_sender_name: senderName,
  smtp_max_frequency: 30, // seconds between emails to the same user
  rate_limit_email_sent: 100, // per hour, now that custom SMTP is on

  mailer_subjects_confirmation: "Confirm your TryGone OS account",
  mailer_templates_confirmation_content: tpl("confirm-signup.html"),
  mailer_subjects_magic_link: "Your TryGone OS sign-in code",
  mailer_templates_magic_link_content: tpl("magic-link.html"),
  mailer_subjects_recovery: "Reset your TryGone OS password",
  mailer_templates_recovery_content: tpl("reset-password.html"),
  mailer_subjects_email_change: "Confirm your new email address",
  mailer_templates_email_change_content: tpl("change-email.html"),
  mailer_subjects_reauthentication: "Your TryGone OS verification code",
  mailer_templates_reauthentication_content: tpl("reauthentication.html"),
};

const preview = Object.fromEntries(
  Object.entries(body).map(([k, v]) => [
    k,
    k === "smtp_pass" ? (v ? `${String(v).slice(0, 3)}…(${String(v).length} chars)` : "<missing>") : typeof v === "string" && v.length > 80 ? `<${v.length} chars>` : v,
  ]),
);
console.log(`Project ${ref}\n`, preview);

if (!apply) {
  console.log("\nDry run. Re-run with --apply to send this to the Management API.");
  process.exit(0);
}
if (!token || !smtpKey) {
  console.error("Set SUPABASE_ACCESS_TOKEN and RESEND_SMTP_KEY.");
  process.exit(1);
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify(body),
});
const text = await res.text();
if (!res.ok) {
  console.error(`Failed: ${res.status} ${text.slice(0, 500)}`);
  process.exit(1);
}
const saved = JSON.parse(text);
console.log("\nApplied. Now:", {
  site_url: saved.site_url,
  smtp_host: saved.smtp_host,
  smtp_admin_email: saved.smtp_admin_email,
  uri_allow_list: saved.uri_allow_list,
});
