"use client";

import { useState } from "react";
import { KeyRoundIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { CopyButton } from "@/components/forms/copy-button";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useServerAction } from "@/hooks/use-server-action";
import { formatDate } from "@/lib/format";
import { createApiKey, revokeApiKey } from "../actions";
import type { ApiKeyRow } from "../queries";

export function ApiKeys({
  orgSlug,
  keys,
  canManage,
  timeZone,
}: {
  orgSlug: string;
  keys: ApiKeyRow[];
  canManage: boolean;
  timeZone: string;
}) {
  const { pending, run } = useServerAction();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("publishable");
  const [origins, setOrigins] = useState("");
  // The raw key exists only in the reply to the create call. Keep it on screen until the dialog is closed.
  const [created, setCreated] = useState<{ key: string; prefix: string } | null>(null);

  const close = () => {
    setOpen(false);
    setCreated(null);
    setName("");
    setOrigins("");
    setKind("publishable");
  };

  return (
    <div className="space-y-4">
      {canManage ? (
        <Button onClick={() => setOpen(true)}>
          <PlusIcon data-icon="inline-start" /> New key
        </Button>
      ) : null}

      {keys.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Used from</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {keys.map((k) => (
                <TableRow key={k.id} className={k.revoked_at ? "opacity-60" : undefined}>
                  <TableCell>
                    <div className="font-medium">{k.name}</div>
                    <div className="text-xs text-muted-foreground">Created {formatDate(k.created_at, timeZone)}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <code className="text-xs">{k.prefix}…</code>{" "}
                    <Badge variant={k.kind === "secret" ? "default" : "secondary"}>{k.kind === "secret" ? "Secret" : "Publishable"}</Badge>
                    {k.revoked_at ? (
                      <Badge variant="destructive" className="ml-1">
                        Revoked
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-56 text-xs text-muted-foreground">
                    {k.kind === "secret" ? "Servers only" : k.allowed_origins.length ? k.allowed_origins.join(", ") : "Any website"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{k.last_used_at ? formatDate(k.last_used_at, timeZone) : "Never"}</TableCell>
                  <TableCell className="text-right">
                    {canManage && !k.revoked_at ? (
                      <ConfirmButton
                        size="xs"
                        variant="outline"
                        title={`Revoke “${k.name}”?`}
                        description="Any website using this key stops working immediately. This can't be undone."
                        confirmLabel="Revoke"
                        action={() => revokeApiKey({ orgSlug, id: k.id })}
                      >
                        Revoke
                      </ConfirmButton>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No keys yet. Create one to use the API from your website.</p>
      )}

      <Dialog open={open} onOpenChange={(o) => !pending && (o ? setOpen(true) : close())}>
        <DialogContent className="sm:max-w-lg">
          {created ? (
            <>
              <DialogHeader>
                <DialogTitle>Copy your key</DialogTitle>
                <DialogDescription>
                  This is the only time it is shown. If you lose it, revoke it and create another.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <code className="block rounded-lg border bg-muted p-3 text-xs break-all">{created.key}</code>
                <div className="flex gap-2">
                  <CopyButton value={created.key} label="Copy key" />
                  <Button variant="ghost" onClick={close}>
                    Done
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>New API key</DialogTitle>
                <DialogDescription>One key per website or server, so you can revoke one without touching the others.</DialogDescription>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    () => createApiKey({ orgSlug }, { name, kind, origins }),
                    (data) => data && setCreated(data),
                  );
                }}
              >
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="key-name">Name</FieldLabel>
                    <Input id="key-name" required autoFocus maxLength={80} placeholder="Careers website" value={name} onChange={(e) => setName(e.target.value)} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="key-kind">Type</FieldLabel>
                    <Dropdown
                      id="key-kind"
                      className="w-full"
                      value={kind}
                      onChange={setKind}
                      options={[
                        { value: "publishable", label: "Publishable: for a web page" },
                        { value: "secret", label: "Secret: for a server" },
                      ]}
                    />
                    <FieldDescription>
                      {kind === "publishable"
                        ? "Safe to put in a web page. It can list your published opportunities and send applications, nothing more."
                        : "Can also read applications and download CVs. Keep it on your server and never put it in a web page."}
                    </FieldDescription>
                  </Field>
                  {kind === "publishable" ? (
                    <Field>
                      <FieldLabel htmlFor="key-origins">Websites (optional)</FieldLabel>
                      <Textarea id="key-origins" className="min-h-16" placeholder="https://careers.example.com" value={origins} onChange={(e) => setOrigins(e.target.value)} />
                      <FieldDescription>
                        If set, browsers can only use the key from these addresses. One per line. Leave empty if the key is used from a server.
                      </FieldDescription>
                    </Field>
                  ) : null}
                  <Button type="submit" disabled={pending || name.trim().length < 2}>
                    <KeyRoundIcon data-icon="inline-start" />
                    {pending ? "Creating…" : "Create key"}
                  </Button>
                </FieldGroup>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
