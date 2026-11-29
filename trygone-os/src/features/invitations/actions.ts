"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { tags } from "@/lib/data/tags";
import { confirmLink, sendAccountEmail, tooManyAccountEmails } from "@/lib/auth/account-emails";
import { getInvitation } from "./queries";

export type InviteFormState = {
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

export async function acceptInvitation(_: InviteFormState, formData: FormData): Promise<InviteFormState> {
  const token = tokenSchema.safeParse(formData.get("token"));
  if (!token.success) return { error: "This invitation link is not valid." };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect(`/login?next=/invite/${token.data}`);

  const { data: orgId, error } = await supabase.rpc("accept_invitation", { p_token: token.data });
  if (error || !orgId) {
    if (error && ["42501", "22023", "P0002", "P0429"].includes(error.code)) return { error: error.message };
    console.error("[acceptInvitation]", error?.code, error?.message);
    return { error: "We couldn't accept the invitation. Try again." };
  }

  updateTag(tags.userOrgs(userId));
  updateTag(tags.org(orgId));
  const { data: org } = await supabase.from("organizations").select("slug").eq("id", orgId).maybeSingle();
  redirect(org ? `/o/${org.slug}` : "/");
}

/**
 * Account emails for invitees. The address always comes from the invitation,
 * never from the form, and ownership is proven by opening the emailed link.
 */
async function emailInvitee(input: {
  email: string;
  token: string;
  tokenHash: string;
  type: string;
  subject: string;
  message: string;
  actionLabel: string;
}): Promise<InviteFormState> {
  const sent = await sendAccountEmail({
    email: input.email,
    subject: input.subject,
    message: input.message,
    actionLabel: input.actionLabel,
    actionUrl: confirmLink(input.tokenHash, input.type, `/invite/${input.token}`),
  });
  if (!sent) {
    return { error: "We couldn't send the email. Ask the person who invited you to check the email setup." };
  }
  return { message: `We sent a link to ${input.email}. Open it to continue.` };
}

export async function createInvitedAccount(_: InviteFormState, formData: FormData): Promise<InviteFormState> {
  const parsed = z
    .object({
      token: tokenSchema,
      fullName: z.string().trim().min(2, "Enter your name").max(120),
      password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
    })
    .safeParse({
      token: formData.get("token"),
      fullName: formData.get("fullName"),
      password: formData.get("password"),
    });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const { token, fullName, password } = parsed.data;
  const invitation = await getInvitation(token);
  if (!invitation || invitation.status !== "pending") return { error: "This invitation is no longer valid." };
  if (await tooManyAccountEmails(invitation.email)) return { error: "Too many emails. Wait a few minutes and try again." };

  const { data, error } = await createAdminClient().auth.admin.generateLink({
    type: "signup",
    email: invitation.email,
    password,
    options: { data: { full_name: fullName } },
  });
  if (error || !data.properties) {
    if (error?.code === "email_exists") return { error: "You already have an account. Sign in instead." };
    if (error?.code === "weak_password") return { fieldErrors: { password: [error.message] } };
    console.error("[createInvitedAccount]", error?.code, error?.message);
    return { error: "We couldn't create your account. Try again in a moment." };
  }

  return emailInvitee({
    email: invitation.email,
    token,
    tokenHash: data.properties.hashed_token,
    type: data.properties.verification_type,
    subject: "Confirm your email",
    message: `Confirm your email address to join ${invitation.organization_name}. If you didn't ask for this, ignore this email.`,
    actionLabel: "Confirm and continue",
  });
}

export async function emailSignInLink(_: InviteFormState, formData: FormData): Promise<InviteFormState> {
  const token = tokenSchema.safeParse(formData.get("token"));
  if (!token.success) return { error: "This invitation link is not valid." };
  const invitation = await getInvitation(token.data);
  if (!invitation || invitation.status !== "pending" || !invitation.has_account) {
    return { error: "This invitation is no longer valid." };
  }
  if (await tooManyAccountEmails(invitation.email)) return { error: "Too many emails. Wait a few minutes and try again." };

  const { data, error } = await createAdminClient().auth.admin.generateLink({
    type: "magiclink",
    email: invitation.email,
  });
  if (error || !data.properties) {
    console.error("[emailSignInLink]", error?.code, error?.message);
    return { error: "We couldn't create a sign-in link. Try again in a moment." };
  }
  return emailInvitee({
    email: invitation.email,
    token: token.data,
    tokenHash: data.properties.hashed_token,
    type: data.properties.verification_type,
    subject: "Your sign-in link",
    message: `Use this link to sign in and join ${invitation.organization_name}. It works once. If you didn't ask for it, ignore this email.`,
    actionLabel: "Sign in",
  });
}

/** Sign out the wrong account and come back to the invitation. */
export async function switchAccount(formData: FormData) {
  const token = tokenSchema.safeParse(formData.get("token"));
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(token.success ? `/invite/${token.data}` : "/login");
}
