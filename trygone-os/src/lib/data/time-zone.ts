import "server-only";
import { getCurrentUser } from "@/lib/auth/dal";
import { safeTimeZone } from "@/features/hr/dates";
import { cachedOrganizationProfile, cachedProfile } from "./loaders";

/** The zone to show times in: the viewer's own setting, else the organization's, else UTC. */
export async function getViewerTimeZone(orgId: string) {
  const user = await getCurrentUser();
  const [profile, org] = await Promise.all([cachedProfile(user.id), cachedOrganizationProfile(orgId)]);
  const own = profile?.timezone;
  return safeTimeZone(own && own !== "UTC" ? own : org.timezone);
}
