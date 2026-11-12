import { EmailButton, EmailHeading, EmailLayout, EmailText, PreferencesFooter } from "./components/layout";

/**
 * Shared template for notifications emitted by database triggers through
 * private.notify(): it always provides title, body, link, organization_name
 * and actor_name. Each registry key gives it its own subject and wording.
 */
export type ActivityNotificationProps = {
  title: string;
  body?: string | null;
  link?: string | null;
  organization_name?: string | null;
  actor_name?: string | null;
  intro: string;
  action_label: string;
  app_url: string;
};

export function ActivityNotificationEmail(v: ActivityNotificationProps) {
  const href = v.link ? `${v.app_url}${v.link}` : v.app_url;
  return (
    <EmailLayout preview={v.intro} footer={<PreferencesFooter appUrl={v.app_url} />}>
      <EmailText muted>{v.organization_name ?? "TryGone OS"}</EmailText>
      <EmailHeading>{v.title}</EmailHeading>
      <EmailText>{v.intro}</EmailText>
      {v.body ? (
        <EmailText muted>
          <span style={{ whiteSpace: "pre-line" }}>{v.body}</span>
        </EmailText>
      ) : null}
      <EmailButton href={href}>{v.action_label}</EmailButton>
    </EmailLayout>
  );
}
