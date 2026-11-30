import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { DETAIL_COLUMNS, GENDERS, isMissingTable } from "../meta";

/** Someone's personal details, for HR. Row policies decide who gets them. */
export async function PersonalDetailsCard({ userId }: { userId: string }) {
  const supabase = await createClient();
  const [details, profile] = await Promise.all([
    supabase.from("profile_details").select(DETAIL_COLUMNS).eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("phone").eq("id", userId).maybeSingle(),
  ]);
  if (isMissingTable(details.error)) return null;
  if (details.error) throw new Error(details.error.message);
  const d = details.data;
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ");
  const rows: [string, string | null | undefined][] = [
    ["Phone", profile.data?.phone],
    ["Date of birth", d?.date_of_birth ? formatDate(d.date_of_birth) : null],
    ["Gender", d?.gender ? GENDERS[d.gender as keyof typeof GENDERS] : null],
    ["Address", join(d?.address, d?.city, d?.country)],
    ["Emergency contact", join(d?.emergency_contact_name, d?.emergency_contact_relation)],
    ["Emergency phone", d?.emergency_contact_phone],
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-xl font-normal">Personal details</CardTitle>
        <CardDescription>Filled in by this person. Visible to HR and to them.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 sm:grid-cols-2">
          {rows.map(([term, value]) => (
            <div key={term}>
              <dt className="text-xs text-muted-foreground">{term}</dt>
              <dd className="text-sm">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
