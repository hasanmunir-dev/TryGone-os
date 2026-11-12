import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

/** Form-level error or success message (field errors render next to fields). */
export function FormStatus({ error, message }: { error?: string; message?: string }) {
  if (error) {
    return (
      <Alert variant="destructive" aria-live="polite">
        <CircleAlertIcon />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (message) {
    return (
      <Alert aria-live="polite" className="border-primary/25 bg-secondary/60">
        <CircleCheckIcon className="text-primary" />
        <AlertDescription className="text-secondary-foreground">{message}</AlertDescription>
      </Alert>
    );
  }
  return null;
}

/** Zod-flattened field errors → the shape <FieldError errors> expects. */
export function toFieldErrors(messages: string[] | undefined) {
  return messages?.map((message) => ({ message }));
}
