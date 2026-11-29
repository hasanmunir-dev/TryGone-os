import { EmailButton, EmailDivider, EmailHeading, EmailLayout, EmailText } from "./components/layout";

export type OrganizationInvitationProps = {
  organization_name: string;
  inviter_name: string;
  role_name: string;
  invite_url: string;
  expires_on: string;
  message?: string | null;
};

export function OrganizationInvitationEmail(v: OrganizationInvitationProps) {
  return (
    <EmailLayout preview={`${v.inviter_name} invited you to ${v.organization_name}`}>
      <EmailHeading>Join {v.organization_name}</EmailHeading>
      <EmailText>
        {v.inviter_name} invited you to <strong>{v.organization_name}</strong> on TryGone OS as{" "}
        <strong>{v.role_name}</strong>.
      </EmailText>
      {v.message ? <EmailText muted>&ldquo;{v.message}&rdquo;</EmailText> : null}
      <EmailButton href={v.invite_url}>Accept invitation</EmailButton>
      <EmailText muted>This link works once, only for this email address, and expires on {v.expires_on}.</EmailText>
      <EmailDivider />
      <EmailText muted>If you weren&apos;t expecting this, you can ignore the email.</EmailText>
    </EmailLayout>
  );
}
