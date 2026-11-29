import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const invitationSchema = z.object({
  organization_name: z.string(),
  email: z.string(),
  status: z.string(),
  expires_at: z.string(),
  invited_by_name: z.string().nullish(),
  message: z.string().nullish(),
  roles: z.array(z.string()),
  has_account: z.boolean(),
});

export type Invitation = z.infer<typeof invitationSchema>;

/** Public preview of an invitation by its secret token. Null when unknown or already used. */
export async function getInvitation(token: string): Promise<Invitation | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_invitation", { p_token: token });
  if (error) throw new Error(`Could not load the invitation: ${error.message}`);
  return data ? invitationSchema.parse(data) : null;
}
