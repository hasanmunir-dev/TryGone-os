import { BellOffIcon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ChatHeaderProps = {
  /** The line under the name: members, or where the chat belongs. */
  subtitle?: React.ReactNode;
  /** Before the name, such as the way back on a phone. */
  leading?: React.ReactNode;
  /** After the search button, such as "Join channel". */
  actions?: React.ReactNode;
  /** "h2" where the page already has its main heading. */
  titleAs?: "h1" | "h2";
};

/** The top of a chat. Clicking the name opens its details. */
export function ChatHeader({
  title,
  subtitle,
  leading,
  actions,
  titleAs: Title = "h1",
  muted,
  onDetails,
  onSearch,
}: ChatHeaderProps & {
  title: string;
  muted?: boolean;
  /** Absent while the chat is still loading. */
  onDetails?: () => void;
  onSearch?: () => void;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      {leading}
      <div className="min-w-0 flex-1">
        {/* The whole block is clickable: the button's area covers the line below too. */}
        <div className="relative -mx-1.5 w-fit max-w-full rounded-md px-1.5 hover:bg-muted">
          <Title className="min-w-0 font-serif text-2xl">
            <button
              type="button"
              aria-haspopup="dialog"
              title="Chat details"
              disabled={!onDetails}
              onClick={onDetails}
              // The focus ring goes round the whole clickable block, not just the name.
              className="flex max-w-full cursor-pointer items-center gap-2 text-left after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring disabled:cursor-default"
            >
              <span className="truncate">{title}</span>
              {muted ? <BellOffIcon role="img" aria-label="Muted" className="size-4 shrink-0 text-muted-foreground" /> : null}
            </button>
          </Title>
          {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="Search this chat" title="Search this chat" disabled={!onSearch} onClick={onSearch}>
        <SearchIcon />
      </Button>
      {actions}
    </div>
  );
}
