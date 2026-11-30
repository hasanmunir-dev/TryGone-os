"use client";

import { memo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { CheckIcon, CopyIcon } from "lucide-react";
import { remarkUnderline } from "./underline";

const plugins = [remarkGfm, remarkBreaks, remarkUnderline];

// "node" is taken out of the props so it doesn't reach the HTML element.
/* eslint-disable @typescript-eslint/no-unused-vars */
const components: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
  // A picture from another website would tell that site who is reading, so it
  // stays a link. Pictures belong in attachments.
  img: ({ src, alt }) =>
    typeof src === "string" && src ? (
      <a href={src} target="_blank" rel="noopener noreferrer nofollow">
        {alt || src}
      </a>
    ) : null,
  pre: ({ node: _node, ...props }) => <CodeBlock {...props} />,
  table: ({ node: _node, ...props }) => (
    <div className="overflow-x-auto">
      <table {...props} />
    </div>
  ),
};
/* eslint-enable @typescript-eslint/no-unused-vars */

/**
 * Text written in Markdown. Raw HTML is shown as text, never run. Memoised:
 * a long conversation isn't parsed again on every change around it.
 */
export const Markdown = memo(function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={plugins} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
});

function CodeBlock(props: React.ComponentProps<"pre">) {
  const pre = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div className="group/code relative">
      <pre ref={pre} {...props} />
      <button
        type="button"
        aria-label="Copy code"
        onClick={() => {
          void navigator.clipboard.writeText(pre.current?.textContent ?? "").then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
        className="absolute top-1 right-1 rounded-md border bg-card p-1 text-card-foreground opacity-0 group-hover/code:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-80"
      >
        {copied ? <CheckIcon className="size-3" /> : <CopyIcon className="size-3" />}
      </button>
    </div>
  );
}
