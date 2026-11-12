import { EmailButton, EmailHeading, EmailLayout, EmailText } from "./components/layout";

export type OrganizationCreatedProps = {
  recipient_name?: string | null;
  organization_name: string;
  workspace_url: string;
};

export function OrganizationCreatedEmail(v: OrganizationCreatedProps) {
  return (
    <EmailLayout preview={`${v.organization_name} is ready on TryGone OS`}>
      <EmailHeading>Your workspace is ready</EmailHeading>
      <EmailText>Hi {v.recipient_name || "there"},</EmailText>
      <EmailText>
        You created <strong>{v.organization_name}</strong> on TryGone OS. You&apos;re its owner, so you can invite your
        team, set up roles and start your first project.
      </EmailText>
      <EmailButton href={v.workspace_url}>Open {v.organization_name}</EmailButton>
      <EmailText muted>If you didn&apos;t create this organization, reply to this email and we&apos;ll look into it.</EmailText>
    </EmailLayout>
  );
}
