"use client";

import { cn } from "@/lib/utils";

/** The drawn pages of a certificate or letter, one under another. */
export function Sheets({ sheets, label }: { sheets: HTMLCanvasElement[]; label: string }) {
  const many = sheets.length > 1;
  return (
    <div className={cn("space-y-3", many && "max-h-[75svh] overflow-y-auto rounded-md")}>
      {sheets.map((sheet, i) => (
        <figure key={i} className="space-y-1">
          <canvas
            ref={(canvas) => {
              canvas?.getContext("2d")?.drawImage(sheet, 0, 0);
            }}
            width={sheet.width}
            height={sheet.height}
            role="img"
            aria-label={many ? `${label}, page ${i + 1} of ${sheets.length}` : label}
            className={cn(
              "mx-auto h-auto w-auto max-w-full rounded-md border bg-card",
              many ? "w-full" : "max-h-[75svh]",
            )}
          />
          {many ? (
            <figcaption className="text-center text-xs text-muted-foreground">
              Page {i + 1} of {sheets.length}
            </figcaption>
          ) : null}
        </figure>
      ))}
    </div>
  );
}
