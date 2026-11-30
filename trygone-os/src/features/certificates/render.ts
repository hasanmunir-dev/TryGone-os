// TryGone's built-in design (A4 landscape, "Editorial Left"). Only the TryGone
// organization has the template that uses it. The same code draws the preview
// and the PNG that is issued, so they match.
// Coordinates are CSS pixels of the 297 × 210 mm design.

import type { CertificateWording } from "./fields";

export const SHEET_WIDTH = 1122.52;
export const SHEET_HEIGHT = 793.7;

const FOREST = "#315b45";
const IVORY = "#f7f5ef";
const CLAY = "#c47759";
const INK = "#1c2822";
const MUTED = "#52635a";
const MONO = 'Consolas, Menlo, "Liberation Mono", monospace';

/** Left and right edges of the text area. */
const LEFT = 177.6;
const RIGHT = 1028;

export type Picture = { source: CanvasImageSource; width: number; height: number };

export type CertificateData = {
  wording: CertificateWording;
  recipientName: string;
  certificateId: string;
  organizationName: string;
};

export type CertificateAssets = {
  /** CSS font-family lists for the two typefaces. */
  serif: string;
  sans: string;
  logo: Picture | null;
  signature1: Picture | null;
  signature2: Picture | null;
};

type TextStyle = {
  family: string;
  size: number;
  weight?: number;
  italic?: boolean;
  color: string;
  spacing?: number;
  align?: "left" | "center" | "right";
  upper?: boolean;
  /** The text shrinks to fit, then is cut with an ellipsis. */
  maxWidth?: number;
  /** How far it may shrink, as a share of the size. */
  minScale?: number;
};

/** Scripts whose letters join up: extra spacing would pull them apart. */
const JOINED_SCRIPT = /[֐-ࣿऀ-෿יִ-﷿ﹰ-﻿]/;

function prepare(ctx: CanvasRenderingContext2D, value: string, style: TextStyle) {
  let text = style.upper ? value.toUpperCase() : value;
  const spacing = JOINED_SCRIPT.test(text) ? 0 : (style.spacing ?? 0);
  const native = "letterSpacing" in ctx;
  const apply = (factor: number) => {
    ctx.font = `${style.italic ? "italic " : ""}${style.weight ?? 400} ${style.size * factor}px ${style.family}`;
    if (native) ctx.letterSpacing = `${spacing * factor}px`;
  };
  // Width without the spacing that would follow the last letter.
  const measure = (s: string, factor: number) => {
    if (!s) return 0;
    const width = ctx.measureText(s).width;
    return native ? width - spacing * factor : width + spacing * factor * (s.length - 1);
  };

  let factor = 1;
  apply(factor);
  let width = measure(text, factor);
  const max = style.maxWidth ?? Infinity;
  if (width > max) {
    factor = Math.max(style.minScale ?? 0.55, max / width);
    apply(factor);
    width = measure(text, factor);
    if (width > max) {
      let cut = text;
      while (cut.length > 1 && measure(`${cut}…`, factor) > max) cut = cut.slice(0, -1);
      text = `${cut.trimEnd()}…`;
      width = measure(text, factor);
    }
  }
  return { text, width, factor, spacing, native };
}

/** Draws one line with its baseline at y and returns its width. */
function line(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, style: TextStyle) {
  if (!value.trim()) return 0;
  const { text, width, factor, spacing, native } = prepare(ctx, value, style);
  const start = style.align === "right" ? x - width : style.align === "center" ? x - width / 2 : x;
  ctx.fillStyle = style.color;
  if (native || spacing === 0) {
    ctx.fillText(text, start, y);
  } else {
    // Browsers without canvas letter spacing: place each letter.
    for (let i = 0; i < text.length; i++) {
      ctx.fillText(text[i], start + ctx.measureText(text.slice(0, i)).width + spacing * factor * i, y);
    }
  }
  if (native) ctx.letterSpacing = "0px";
  return width;
}

function wrap(ctx: CanvasRenderingContext2D, value: string, style: TextStyle, maxWidth: number, maxLines: number) {
  ctx.font = `${style.weight ?? 400} ${style.size}px ${style.family}`;
  const lines: string[] = [];
  let current = "";
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    lines.splice(maxLines - 1, lines.length, lines.slice(maxLines - 1).join(" "));
  }
  return lines;
}

function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function path(ctx: CanvasRenderingContext2D, points: [number, number][], close = false) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** The faint geometric pattern and the large figure on the right. */
function watermark(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.strokeStyle = FOREST;
  ctx.fillStyle = FOREST;
  const stroke = (alpha: number, width: number, points: [number, number][], close = false) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    path(ctx, points, close);
  };
  for (let ox = 0; ox < SHEET_WIDTH; ox += 140) {
    for (let oy = 0; oy < SHEET_HEIGHT; oy += 140) {
      const at = (x: number, y: number): [number, number] => [ox + x, oy + y];
      stroke(0.035, 0.6, [at(140, 0), at(0, 0), at(0, 140)]);
      stroke(0.038, 0.75, [at(70, 18), at(115, 44), at(115, 96), at(70, 122), at(25, 96), at(25, 44)], true);
      stroke(0.032, 0.55, [at(70, 18), at(70, 122)]);
      stroke(0.032, 0.55, [at(25, 44), at(115, 96)]);
      stroke(0.032, 0.55, [at(115, 44), at(25, 96)]);
      ctx.globalAlpha = 0.045;
      circle(ctx, ox + 70, oy + 70, 2.2);
      ctx.fill();
    }
  }
  ctx.translate(895, 396.85);
  ctx.globalAlpha = 0.035;
  ctx.lineWidth = 1.2;
  circle(ctx, 0, 0, 230);
  ctx.stroke();
  ctx.lineWidth = 0.7;
  ctx.setLineDash([4, 6]);
  circle(ctx, 0, 0, 185);
  ctx.stroke();
  ctx.setLineDash([]);
  stroke(
    0.035,
    1,
    [
      [0, -160],
      [138.56, -80],
      [138.56, 80],
      [0, 160],
      [-138.56, 80],
      [-138.56, -80],
    ],
    true,
  );
  stroke(0.035, 0.7, [
    [-250, 0],
    [250, 0],
  ]);
  stroke(0.035, 0.7, [
    [0, -250],
    [0, 250],
  ]);
  ctx.restore();
}

/** The forest green band down the left edge. */
function band(ctx: CanvasRenderingContext2D, spine: string, sans: string) {
  const width = 83.1;
  const middle = width / 2;
  rect(ctx, 0, 0, width, SHEET_HEIGHT, FOREST);
  rect(ctx, middle - 2.25, 45.3, 4.5, 37.8, CLAY);
  ctx.fillStyle = "rgba(247, 245, 239, 0.6)";
  circle(ctx, middle, 93.35, 2.25);
  ctx.fill();

  ctx.save();
  ctx.translate(middle, 410);
  ctx.rotate(-Math.PI / 2);
  line(ctx, spine, 0, 3, {
    family: sans,
    size: 8.67,
    spacing: 2.43,
    color: "rgba(247, 245, 239, 0.65)",
    align: "center",
    upper: true,
    maxWidth: 520,
  });
  ctx.restore();

  ctx.save();
  ctx.translate(middle - 12, 724.3);
  ctx.scale(0.75, 0.75);
  ctx.strokeStyle = "rgba(247, 245, 239, 0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, 24, 24);
  ctx.strokeStyle = CLAY;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "square";
  path(ctx, [
    [10, 11],
    [22, 11],
  ]);
  path(ctx, [
    [16, 11],
    [16, 22],
  ]);
  ctx.restore();
}

/** The double line border with clay corner marks. */
function frame(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.strokeStyle = FOREST;
  ctx.lineWidth = 1.32;
  ctx.strokeRect(114.06, 30.86, 977.58, 731.88);
  ctx.strokeStyle = "rgba(49, 91, 69, 0.55)";
  ctx.lineWidth = 0.9;
  ctx.strokeRect(119.85, 36.75, 965.9, 720.2);

  ctx.strokeStyle = CLAY;
  ctx.lineWidth = 1.8;
  const [left, top, right, bottom] = [107.3, 24.2, 1098.3, 769.5];
  const [h, v] = [17.8, 19.2];
  path(ctx, [
    [left, top + v],
    [left, top],
    [left + h, top],
  ]);
  path(ctx, [
    [right - h, top],
    [right, top],
    [right, top + v],
  ]);
  path(ctx, [
    [left, bottom - v],
    [left, bottom],
    [left + h, bottom],
  ]);
  path(ctx, [
    [right - h, bottom],
    [right, bottom],
    [right, bottom - v],
  ]);
  ctx.restore();
}

/** Fit a picture into a box, keeping its shape. */
function fit(picture: Picture, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / picture.width, maxHeight / picture.height);
  return { width: picture.width * scale, height: picture.height * scale };
}

function signature(
  ctx: CanvasRenderingContext2D,
  side: "left" | "right",
  picture: Picture | null,
  name: string,
  role: string,
  { serif, sans }: CertificateAssets,
) {
  const right = side === "right";
  const x = right ? RIGHT : LEFT;
  const align = right ? ("right" as const) : ("left" as const);
  if (picture) {
    const size = fit(picture, 196.5, 47.2);
    ctx.save();
    // A scanned signature on white paper blends into the ivory background.
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(picture.source, right ? x - size.width : x, 662.3 - size.height, size.width, size.height);
    ctx.restore();
  } else {
    line(ctx, name, x, 654.3, {
      family: serif,
      size: 18,
      weight: 500,
      italic: true,
      spacing: 0.36,
      color: "rgba(49, 91, 69, 0.9)",
      align,
      maxWidth: 219,
    });
  }
  rect(ctx, right ? RIGHT - 219.2 : LEFT, 668, 219.2, 1.1, "rgba(49, 91, 69, 0.6)");
  line(ctx, role, x, 687.1, {
    family: sans,
    size: 11.33,
    weight: 600,
    spacing: 1.36,
    color: FOREST,
    align,
    upper: true,
    maxWidth: 330,
  });
}

export function drawCertificate(canvas: HTMLCanvasElement, data: CertificateData, assets: CertificateAssets) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw the certificate.");
  const { wording, recipientName, certificateId, organizationName } = data;
  const { serif, sans, logo } = assets;

  ctx.setTransform(canvas.width / SHEET_WIDTH, 0, 0, canvas.height / SHEET_HEIGHT, 0, 0);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.imageSmoothingQuality = "high";
  rect(ctx, 0, 0, SHEET_WIDTH, SHEET_HEIGHT, IVORY);
  watermark(ctx);
  band(ctx, wording.spine, sans);
  frame(ctx);

  // Header: logo (or the organization's name) and the tag on the right.
  if (logo) {
    const size = fit(logo, 245, 49.1);
    ctx.drawImage(logo.source, LEFT, 71.8 + (49.1 - size.height) / 2, size.width, size.height);
  } else {
    line(ctx, organizationName, LEFT, 103.5, {
      family: sans,
      size: 20,
      weight: 700,
      spacing: 4.8,
      color: FOREST,
      upper: true,
      maxWidth: 520,
    });
  }
  const badgeWidth = line(ctx, wording.badge, RIGHT, 99.9, {
    family: sans,
    size: 10,
    weight: 500,
    spacing: 2,
    color: MUTED,
    align: "right",
    upper: true,
    maxWidth: 290,
  });
  if (badgeWidth) rect(ctx, RIGHT - badgeWidth - 16, 92.4, 8, 8, CLAY);

  // Body.
  rect(ctx, LEFT, 199.9, 52.9, 2.3, CLAY);
  line(ctx, wording.heading, LEFT, 251.2, {
    family: serif,
    size: 41.33,
    weight: 600,
    spacing: 5.79,
    color: FOREST,
    upper: true,
    maxWidth: 850,
  });
  line(ctx, wording.presentedLine, LEFT, 292.8, { family: sans, size: 14, spacing: 0.56, color: MUTED, maxWidth: 850 });
  line(ctx, recipientName, LEFT, 348.8, {
    family: serif,
    size: 45.33,
    weight: 700,
    spacing: 1.36,
    color: FOREST,
    maxWidth: 812,
    // A name is never cut short.
    minScale: 0.35,
  });
  rect(ctx, LEFT, 370.6, 585.8, 1.7, CLAY);
  line(ctx, wording.achievementLine, LEFT, 404.3, { family: sans, size: 14, spacing: 0.42, color: MUTED, maxWidth: 850 });
  line(ctx, wording.programName, LEFT, 437.3, {
    family: sans,
    size: 19.33,
    weight: 600,
    spacing: 0.97,
    color: INK,
    maxWidth: 850,
  });
  const message: TextStyle = { family: sans, size: 13.33, color: MUTED, maxWidth: 699 };
  wrap(ctx, wording.message, message, 699, 3).forEach((text, i) => line(ctx, text, LEFT, 474.3 + i * 21.33, message));

  // Date and certificate ID.
  const label: TextStyle = { family: sans, size: 11.73, weight: 500, spacing: 0.47, color: FOREST };
  const labelWidth = line(ctx, wording.dateLabel, LEFT, 579.6, { ...label, maxWidth: 200 });
  line(ctx, wording.date, LEFT + (labelWidth ? labelWidth + 6 : 0), 579.6, {
    ...label,
    weight: 600,
    color: INK,
    maxWidth: 260,
  });
  const idWidth = line(ctx, certificateId, RIGHT, 579.6, {
    family: MONO,
    size: 11.33,
    weight: 600,
    spacing: 0.47,
    color: INK,
    align: "right",
  });
  line(ctx, wording.idLabel, RIGHT - idWidth - 6, 579.6, { ...label, align: "right", maxWidth: 200 });
  rect(ctx, LEFT, 598.2, RIGHT - LEFT, 1, "rgba(49, 91, 69, 0.2)");

  signature(ctx, "left", assets.signature1, wording.sig1Name, wording.sig1Role, assets);
  signature(ctx, "right", assets.signature2, wording.sig2Name, wording.sig2Role, assets);

  // Bottom strip.
  const small: TextStyle = {
    family: sans,
    size: 9.07,
    spacing: 1.87,
    color: "rgba(82, 99, 90, 0.8)",
    upper: true,
    maxWidth: 270,
  };
  line(ctx, wording.issuedBy, LEFT, 721.1, small);
  line(ctx, wording.website, (LEFT + RIGHT) / 2, 722.1, {
    family: sans,
    size: 10.4,
    weight: 600,
    spacing: 1.66,
    color: FOREST,
    align: "center",
    maxWidth: 280,
  });
  line(ctx, wording.footnote, RIGHT, 721.1, { ...small, align: "right" });
}
