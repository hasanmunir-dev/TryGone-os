import "server-only";
import type { ReactElement } from "react";
import { z } from "zod";
import type { Database } from "@/types/database.types";
import { publicEnv } from "@/lib/env";
import { OrganizationCreatedEmail } from "@/emails/organization-created";
import { SystemNoticeEmail } from "@/emails/system-notice";
import { ActivityNotificationEmail } from "@/emails/activity-notification";

export type EmailCategory = Database["public"]["Enums"]["notification_category"];
export type EmailSender = "notifications" | "finance";

export interface EmailTemplateDefinition<S extends z.ZodType> {
  category: EmailCategory;
  /** Essential mail ignores optional preferences (security, invitations, receipts). */
  essential: boolean;
  from: EmailSender;
  variables: S;
  subject: (v: z.infer<S>) => string;
  component: (v: z.infer<S>) => ReactElement;
  /** Plain-text fallback. */
  text: (v: z.infer<S>) => string;
  replyTo?: (v: z.infer<S>) => string | undefined;
}

function defineTemplate<S extends z.ZodType>(def: EmailTemplateDefinition<S>) {
  return def;
}

const appUrl = () => publicEnv.appUrl;

// Variables written by private.notify() for every database-emitted email.
const activityVariables = z.object({
  title: z.string(),
  body: z.string().nullish(),
  link: z.string().nullish(),
  organization_name: z.string().nullish(),
  organization_slug: z.string().nullish(),
  actor_name: z.string().nullish(),
});
type ActivityVars = z.infer<typeof activityVariables>;

function activityTemplate(opts: {
  category: EmailCategory;
  subject: (v: ActivityVars) => string;
  intro: (v: ActivityVars) => string;
  actionLabel: string;
}) {
  return defineTemplate({
    category: opts.category,
    essential: false,
    from: "notifications",
    variables: activityVariables,
    subject: opts.subject,
    component: (v) => (
      <ActivityNotificationEmail
        {...v}
        intro={opts.intro(v)}
        action_label={opts.actionLabel}
        app_url={appUrl()}
      />
    ),
    text: (v) =>
      [opts.intro(v), v.title, v.body ?? "", `${opts.actionLabel}: ${appUrl()}${v.link ?? ""}`]
        .filter(Boolean)
        .join("\n\n"),
  });
}

/**
 * Every email the application can send. Keys must match the `template`
 * values written to email_outbox by database triggers. The dispatcher fails
 * unknown keys instead of guessing. Later phases add their templates here.
 */
export const EMAIL_TEMPLATES = {
  ORGANIZATION_CREATED: defineTemplate({
    category: "organization",
    essential: true,
    from: "notifications",
    variables: z.object({
      recipient_name: z.string().nullish(),
      organization_name: z.string().min(1),
      workspace_url: z.url(),
    }),
    subject: (v) => `${v.organization_name} is ready on TryGone OS`,
    component: (v) => <OrganizationCreatedEmail {...v} />,
    text: (v) =>
      `Hi ${v.recipient_name || "there"},\n\nYou created ${v.organization_name} on TryGone OS. You're its owner, so you can invite your team, set up roles and start your first project.\n\nOpen it: ${v.workspace_url}`,
  }),

  SYSTEM_NOTICE: defineTemplate({
    category: "system",
    essential: true,
    from: "notifications",
    variables: z.object({
      subject: z.string().min(1).max(200),
      heading: z.string().min(1).max(200),
      message: z.string().min(1).max(5000),
      action_label: z.string().nullish(),
      action_url: z.url().nullish(),
    }),
    subject: (v) => v.subject,
    component: (v) => <SystemNoticeEmail {...v} />,
    text: (v) => [v.heading, v.message, v.action_url ? `${v.action_label || "Open"}: ${v.action_url}` : ""]
      .filter(Boolean)
      .join("\n\n"),
  }),

  TASK_ASSIGNED: activityTemplate({
    category: "tasks",
    subject: (v) => `You were assigned ${v.title}`,
    intro: (v) => `${v.actor_name ?? "Someone"} assigned you a task.`,
    actionLabel: "Open task",
  }),

  TASK_COMMENT_MENTION: activityTemplate({
    category: "tasks",
    subject: (v) => v.title,
    intro: (v) => `${v.actor_name ?? "Someone"} mentioned you in a comment.`,
    actionLabel: "View comment",
  }),

  MESSAGE_MENTION: activityTemplate({
    category: "messaging",
    subject: (v) => v.title,
    intro: (v) => `${v.actor_name ?? "Someone"} mentioned you.`,
    actionLabel: "Open conversation",
  }),
} satisfies Record<string, EmailTemplateDefinition<z.ZodType>>;

export type EmailTemplateKey = keyof typeof EMAIL_TEMPLATES;
export type EmailVariables<K extends EmailTemplateKey> = z.input<(typeof EMAIL_TEMPLATES)[K]["variables"]>;

export function isEmailTemplateKey(key: string): key is EmailTemplateKey {
  return Object.prototype.hasOwnProperty.call(EMAIL_TEMPLATES, key);
}
