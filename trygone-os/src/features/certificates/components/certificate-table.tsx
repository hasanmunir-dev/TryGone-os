import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { formatDate } from "@/lib/format";
import { discardCertificate, revokeCertificate } from "../actions";
import { certificateFileName } from "../fields";
import type { CertificateRow } from "../queries";
import { DOCUMENT_TYPES, sectionOf } from "../sections";
import { DownloadButtons } from "./download-buttons";

export function CertificateTable({
  orgSlug,
  rows,
  memberNumbers,
  showRecipient,
  manage,
  empty,
  timeZone,
}: {
  /** Zone to show issue dates in; UTC when omitted. */
  timeZone?: string;
  orgSlug: string;
  rows: CertificateRow[];
  memberNumbers: Map<string, number | null>;
  showRecipient?: boolean;
  /** Revoke published ones and remove unfinished ones. */
  manage?: boolean;
  empty: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {showRecipient ? <TableHead>Recipient</TableHead> : null}
            <TableHead>{rows[0].type === "certificate" ? "Certificate" : "Letter"}</TableHead>
            <TableHead>ID</TableHead>
            <TableHead>Issued</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c) => {
            const number = c.userId ? (memberNumbers.get(c.userId) ?? null) : null;
            const section = sectionOf(c.type).key;
            const letter = section === "letters";
            const published = Boolean(c.driveUrl) && !c.revokedAt;
            return (
              <TableRow key={c.id}>
                {showRecipient ? (
                  <TableCell>
                    {c.userId ? (
                      <Link href={`/o/${orgSlug}/people/${c.userId}`} className="font-medium hover:underline">
                        {c.recipientName}
                      </Link>
                    ) : (
                      <span className="font-medium">{c.recipientName}</span>
                    )}
                    {number !== null ? <div className="text-xs text-muted-foreground">ID {number}</div> : null}
                  </TableCell>
                ) : null}
                <TableCell>
                  <div className="font-medium">{c.program || c.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {letter && c.title !== DOCUMENT_TYPES[c.type] ? `${DOCUMENT_TYPES[c.type]} · ` : ""}
                    {c.title}
                  </div>
                  {c.revokedAt ? (
                    <Badge variant="destructive" className="mt-1" title={c.revokedReason ?? undefined}>
                      Revoked
                    </Badge>
                  ) : !c.driveUrl ? (
                    <Badge variant="outline" className="mt-1">
                      Upload not finished
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">{c.code}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(c.issuedAt, timeZone)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1.5">
                    {published ? (
                      <>
                        <Link
                          href={`/api/certificates/${c.code}/file`}
                          target="_blank"
                          className={buttonVariants({ variant: "outline", size: "xs" })}
                        >
                          View
                        </Link>
                        <DownloadButtons
                          letter={letter}
                          code={c.code}
                          fileName={certificateFileName(c.recipientName, number, c.code)}
                        />
                        {letter ? null : (
                          <a
                            href={c.driveUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={buttonVariants({ variant: "ghost", size: "xs" })}
                          >
                            Drive
                          </a>
                        )}
                      </>
                    ) : null}
                    {manage && published ? (
                      <FormDialog
                        label="Revoke"
                        size="xs"
                        variant="ghost"
                        title={`Revoke ${c.recipientName}'s ${sectionOf(c.type).noun}?`}
                        description={
                          letter
                            ? "Verification will show it as revoked and the app stops serving the file. This can't be undone. Copies already sent stay with their holders."
                            : "Verification will show it as revoked and the app stops serving the file. This can't be undone. A copy opened from the Drive link stays there until you delete it in Drive."
                        }
                        fields={[{ name: "reason", label: "Reason", type: "textarea", required: true, maxLength: 300 }]}
                        action={revokeCertificate.bind(null, { orgSlug, id: c.id, section })}
                        submitLabel="Revoke"
                      />
                    ) : null}
                    {manage && !c.driveUrl ? (
                      <ConfirmButton
                        size="xs"
                        variant="ghost"
                        title="Remove this unfinished one?"
                        description="Its file never reached Google Drive. Generate a new one afterwards."
                        confirmLabel="Remove"
                        action={discardCertificate.bind(null, { orgSlug, id: c.id, section })}
                      >
                        Remove
                      </ConfirmButton>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
