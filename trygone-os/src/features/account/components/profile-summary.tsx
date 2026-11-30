import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/shell/user-avatar";
import { getMemberOrganizations, getMyPlace, getMyProfile } from "../queries";

/** Who you are, at the top of every profile tab: photo, ID, role, department and teams. */
export async function ProfileSummary() {
  const [profile, orgs] = await Promise.all([getMyProfile(), getMemberOrganizations()]);
  const places = await Promise.all(orgs.map(async (org) => ({ org, place: await getMyPlace(org) })));
  const name = profile.display_name || profile.full_name || profile.email;

  return (
    <section className="mb-6 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar name={name} email={profile.email} path={profile.avatar_path} className="size-20 text-xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-3xl leading-tight">{profile.full_name || profile.email}</h1>
          <p className="truncate text-sm text-muted-foreground">{profile.email}</p>
          {profile.headline ? <p className="mt-1 text-sm">{profile.headline}</p> : null}
        </div>
      </div>
      {places.map(({ org, place }) => {
        const facts: [string, string | number | null][] = org.isExternal
          ? [
              ["Organization", org.name],
              ["Role", place.roles],
            ]
          : [
              ["Employee ID", place.memberNumber],
              ["Organization", org.name],
              ["Role", place.roles],
              ["Job title", place.title],
              ["Department", place.department],
            ];
        return (
          <div key={org.id} className="mt-4 border-t pt-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {facts.map(([term, value]) => (
                <div key={term} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{term}</dt>
                  <dd className="truncate text-sm font-medium">{value || "—"}</dd>
                </div>
              ))}
              {org.isExternal ? null : (
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">Teams</dt>
                  <dd className="mt-0.5 flex flex-wrap gap-1 text-sm">
                    {place.teams.length
                      ? place.teams.map((t) => (
                          <Badge key={t.id} variant="secondary">
                            {t.name}
                            {t.isLead ? " · lead" : ""}
                          </Badge>
                        ))
                      : "—"}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        );
      })}
    </section>
  );
}
