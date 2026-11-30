import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleAlertIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AvatarUploader } from "@/features/account/components/avatar-uploader";
import { PersonalDetailsForm } from "@/features/account/components/personal-details-form";
import { ProfileForm } from "@/features/account/components/profile-form";
import { getMemberOrganizations, getMyProfile, missingFromProfile } from "@/features/account/queries";

export const metadata: Metadata = { title: "Profile" };

export default function AccountPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Profile />
    </Suspense>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-xl font-normal">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

async function Profile() {
  const [profile, orgs] = await Promise.all([getMyProfile(), getMemberOrganizations()]);
  const isStaff = orgs.some((o) => !o.isExternal);
  const { missing, total } = missingFromProfile(profile, isStaff);

  return (
    <div className="space-y-6">
      {missing.length ? (
        <Alert>
          <CircleAlertIcon />
          <AlertDescription>
            Your profile is {Math.round(((total - missing.length) / total) * 100)}% complete. Still to add: {missing.join(", ")}.
          </AlertDescription>
        </Alert>
      ) : null}

      <Section title="Photo" description="Shown beside your name in messages, tasks and lists.">
        <AvatarUploader userId={profile.userId} name={profile.full_name} email={profile.email} avatarPath={profile.avatar_path} />
      </Section>

      <Section title="About you" description="Visible to people in your organization.">
        <ProfileForm
          userId={profile.userId}
          initial={{
            full_name: profile.full_name ?? "",
            display_name: profile.display_name ?? "",
            headline: profile.headline ?? "",
            bio: profile.bio ?? "",
            phone: profile.phone ?? "",
            timezone: profile.timezone ?? "UTC",
          }}
        />
      </Section>

      <Section title="Personal details" description="Only you and your organization's HR can see these.">
        {profile.detailsReady ? (
          <PersonalDetailsForm
            userId={profile.userId}
            initial={{
              date_of_birth: profile.details?.date_of_birth ?? "",
              gender: profile.details?.gender ?? "",
              address: profile.details?.address ?? "",
              city: profile.details?.city ?? "",
              country: profile.details?.country ?? "",
              emergency_contact_name: profile.details?.emergency_contact_name ?? "",
              emergency_contact_relation: profile.details?.emergency_contact_relation ?? "",
              emergency_contact_phone: profile.details?.emergency_contact_phone ?? "",
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Not set up yet. An administrator needs to apply the database migration <code>20261130000300_profile_details.sql</code>.
          </p>
        )}
      </Section>
    </div>
  );
}
