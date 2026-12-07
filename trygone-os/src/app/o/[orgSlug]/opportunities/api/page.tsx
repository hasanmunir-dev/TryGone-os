import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { Pagination } from "@/components/filters/pagination";
import { ApiKeys } from "@/features/opportunities/components/api-keys";
import { getApiKeys, getOpportunitiesContext } from "@/features/opportunities/queries";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { publicEnv } from "@/lib/env";
import { pageParam, paginate } from "@/lib/list-params";

export const metadata: Metadata = { title: "API access" };

type Props = PageProps<"/o/[orgSlug]/opportunities/api">;

export default function ApiPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ApiPageContent {...props} />
    </Suspense>
  );
}

const Code = ({ children }: { children: string }) => (
  <pre className="overflow-x-auto rounded-lg border bg-muted p-3 text-xs leading-relaxed">
    <code>{children}</code>
  </pre>
);

async function ApiPageContent({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canKeys && !ctx.canManage) return <NoAccess permission="api_keys.manage" />;
  const [keys, timeZone] = await Promise.all([ctx.canKeys ? getApiKeys(ctx.org.id) : [], getViewerTimeZone(ctx.org.id)]);
  const url = `${publicEnv.appUrl}/api/v1`;
  const page = paginate(keys, pageParam(query), 10);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">API keys</CardTitle>
          <CardDescription>
            A key belongs to {ctx.org.name} alone: whoever holds it can see {ctx.org.name}&apos;s published listings and send
            applications to it, and nothing of any other organization.
          </CardDescription>
        </CardHeader>
        <CardContent className="group/list">
          {ctx.canKeys ? (
            <>
              <ApiKeys orgSlug={ctx.org.slug} keys={page.rows} timeZone={timeZone} canManage />
              <Pagination {...page} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Only people with the “api_keys.manage” permission can see and create keys.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Using the API</CardTitle>
          <CardDescription>
            One set of endpoints for careers, internships, opportunities, programs and workshops. Send the key as a bearer token.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <div className="space-y-2">
            <h3 className="font-medium">List what you published</h3>
            <Code>{`curl ${url}/listings?kind=internship \\
  -H "Authorization: Bearer tgpk_…"`}</Code>
            <p className="text-muted-foreground">
              Filters: <code>kind</code> (career, internship, opportunity, program, workshop), <code>availability</code>,{" "}
              <code>department</code>, <code>phase</code> (upcoming or past, for workshops), <code>limit</code>, <code>offset</code>.
              <code> GET {url}/listings/&#123;slug&#125;</code> returns one. Every listing carries the form to show under{" "}
              <code>application.fields</code>, which differs by kind.
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Send an application or a registration</h3>
            <Code>{`curl ${url}/listings/frontend-intern/applications \\
  -H "Authorization: Bearer tgpk_…" \\
  -F fullName="Ada Lovelace" -F email=ada@example.com \\
  -F skills="React, Figma" -F experience="…" -F consent=true \\
  -F resume=@cv.pdf`}</Code>
            <p className="text-muted-foreground">
              The same endpoint takes every kind. Fields and whether a CV is needed follow the listing&apos;s kind: a workshop
              registration is JSON with <code>fullName</code>, <code>email</code> and <code>level</code>. The CV is saved to
              Google Drive and its link is stored with the application. Errors come back as{" "}
              <code>{`{ "error": { "code", "message", "fields" } }`}</code>.
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">Read applications (secret keys, from your server)</h3>
            <Code>{`curl "${url}/applications?listing=frontend-intern&status=new" \\
  -H "Authorization: Bearer tgsk_…"
curl ${url}/applications/{id}/resume -H "Authorization: Bearer tgsk_…" -o cv.pdf`}</Code>
          </div>
          <div className="space-y-2">
            <h3 className="font-medium">From a web page</h3>
            <Code>{`const res = await fetch("${url}/listings?kind=career", {
  headers: { Authorization: "Bearer tgpk_…" },
});
const { data } = await res.json();`}</Code>
            <p className="text-muted-foreground">
              Use a publishable key and list your website under it, so other websites can&apos;t use it in a browser. For a
              server-rendered site, keep the key in an environment variable.{" "}
              <code>GET {url}/schema</code> describes every kind&apos;s form without a key.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
