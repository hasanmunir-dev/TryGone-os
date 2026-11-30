import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarUrl } from "@/lib/avatar";
import { cn } from "@/lib/utils";

export function initials(name: string | null | undefined, email: string) {
  const source = (name ?? "").trim() || email.split("@")[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function UserAvatar({
  name,
  email,
  path,
  className,
}: {
  name: string | null;
  email: string;
  /** Their picture; the initials show without one, and while it loads. */
  path?: string | null;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-8", className)}>
      {path ? <AvatarImage src={avatarUrl(path)} alt="" /> : null}
      <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">
        {initials(name, email)}
      </AvatarFallback>
    </Avatar>
  );
}
