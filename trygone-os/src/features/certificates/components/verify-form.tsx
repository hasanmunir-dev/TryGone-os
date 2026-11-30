import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Looks a certificate up by its ID. A plain form, so it works without scripts. */
export function VerifyForm({ defaultValue }: { defaultValue?: string }) {
  return (
    <form action="/verify" className="flex w-full max-w-lg flex-col gap-2 sm:flex-row">
      <label htmlFor="certificate-code" className="sr-only">
        Certificate ID
      </label>
      <Input
        id="certificate-code"
        name="code"
        required
        maxLength={40}
        defaultValue={defaultValue}
        placeholder="TG-XXXX-XXXX-XXXX"
        autoComplete="off"
        spellCheck={false}
        className="h-10 flex-1 font-mono uppercase"
      />
      <Button type="submit" size="lg">
        Verify
      </Button>
    </form>
  );
}
