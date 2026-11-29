import type { Metadata } from "next";
import { MessagesSquareIcon } from "lucide-react";

export const metadata: Metadata = { title: "Messages" };

export default function MessagesPage() {
  return (
    <div className="m-auto w-full max-w-md rounded-xl border bg-card p-10 text-center">
      <MessagesSquareIcon className="mx-auto mb-3 size-6 text-muted-foreground" />
      <h1 className="font-serif text-2xl">Messages</h1>
      <p className="mt-2 text-sm text-muted-foreground">Choose a conversation on the left.</p>
    </div>
  );
}
