import { EmailButton, EmailHeading, EmailLayout, EmailText } from "./components/layout";

export type SystemNoticeProps = {
  heading: string;
  message: string;
  action_label?: string | null;
  action_url?: string | null;
};

export function SystemNoticeEmail(v: SystemNoticeProps) {
  return (
    <EmailLayout preview={v.message.slice(0, 120)}>
      <EmailHeading>{v.heading}</EmailHeading>
      {v.message.split(/\n{2,}/).map((paragraph, i) => (
        <EmailText key={i}>{paragraph}</EmailText>
      ))}
      {v.action_url ? <EmailButton href={v.action_url}>{v.action_label || "Open TryGone OS"}</EmailButton> : null}
    </EmailLayout>
  );
}
