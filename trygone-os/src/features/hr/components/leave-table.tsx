import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog, type FieldSpec } from "@/components/forms/form-dialog";
import { formatDate } from "@/lib/format";
import { cancelLeave, decideLeave } from "../actions";
import { LEAVE_STATUS_VARIANT } from "../meta";
import type { getLeaveRequestPage } from "../queries";

const noteField: FieldSpec[] = [{ name: "note", label: "Note (optional)", type: "textarea", maxLength: 500 }];

export function LeaveTable({
  requests,
  typeNames,
  names,
  currentUserId,
  canDecide,
  empty,
}: {
  requests: Awaited<ReturnType<typeof getLeaveRequestPage>>["rows"];
  typeNames: Map<string, string>;
  /** When given, a column shows who asked. */
  names?: Map<string, string>;
  currentUserId: string;
  canDecide: boolean;
  empty: string;
}) {
  if (!requests.length) return <p className="text-sm text-muted-foreground">{empty}</p>;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {names ? <TableHead>Person</TableHead> : null}
            <TableHead>Type</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead>Days</TableHead>
            <TableHead>Status</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((r) => {
            const mine = r.user_id === currentUserId;
            return (
              <TableRow key={r.id}>
                {names ? <TableCell className="font-medium">{names.get(r.user_id) ?? "Former member"}</TableCell> : null}
                <TableCell>
                  {typeNames.get(r.leave_type_id)}
                  {r.reason ? <div className="max-w-64 truncate text-xs text-muted-foreground" title={r.reason}>{r.reason}</div> : null}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDate(r.starts_on)}
                  {r.ends_on !== r.starts_on ? ` to ${formatDate(r.ends_on)}` : ""}
                </TableCell>
                <TableCell>{Number(r.days)}</TableCell>
                <TableCell>
                  <Badge
                    variant={LEAVE_STATUS_VARIANT[r.status as keyof typeof LEAVE_STATUS_VARIANT] ?? "outline"}
                    className="capitalize"
                  >
                    {r.status}
                  </Badge>
                  {r.decision_note ? <div className="max-w-48 text-xs text-muted-foreground">{r.decision_note}</div> : null}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {r.status === "pending" && mine ? (
                    <ConfirmButton
                      size="xs"
                      variant="ghost"
                      title="Cancel this request?"
                      description="You can send a new one afterwards."
                      confirmLabel="Cancel request"
                      action={cancelLeave.bind(null, { requestId: r.id })}
                    >
                      Cancel
                    </ConfirmButton>
                  ) : null}
                  {r.status === "pending" && canDecide && !mine ? (
                    <span className="inline-flex gap-1">
                      <FormDialog
                        label="Approve"
                        size="xs"
                        title="Approve leave"
                        fields={noteField}
                        action={decideLeave.bind(null, { requestId: r.id, approve: true })}
                        submitLabel="Approve"
                      />
                      <FormDialog
                        label="Decline"
                        size="xs"
                        variant="outline"
                        title="Decline leave"
                        fields={noteField}
                        action={decideLeave.bind(null, { requestId: r.id, approve: false })}
                        submitLabel="Decline"
                      />
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
