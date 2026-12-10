// Browser-side downloads. A certificate is issued as a PNG and its PDF made from
// it; a letter is issued as a PDF.

import { PAGE_SIZES } from "./template-model";

/** The paper whose shape matches the picture, in PDF points. */
function pageFor(width: number, height: number) {
  const ratio = width / height;
  const [best] = Object.values(PAGE_SIZES).sort(
    (a, b) => Math.abs(a.exportWidth / a.exportHeight - ratio) - Math.abs(b.exportWidth / b.exportHeight - ratio),
  );
  const points = (pixels: number) => Math.round(((pixels * 72) / 300) * 100) / 100;
  return { width: points(best.exportWidth), height: points(best.exportHeight) };
}

export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function toBlob(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg", quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't create the image."))), type, quality),
  );
}

/** A one-page PDF filled by the picture. */
export async function pngToPdf(png: Blob): Promise<Blob> {
  const image = await createImageBitmap(png);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't create the PDF.");
  context.drawImage(image, 0, 0);
  image.close();
  return canvasesToPdf([canvas]);
}

/** A PDF with one page filled by each picture. */
export async function canvasesToPdf(canvases: HTMLCanvasElement[], quality = 0.95): Promise<Blob> {
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (chunk: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets.push(length);
    write(`${offsets.length} 0 obj\n${body}\n`);
    if (stream) {
      write("stream\n");
      write(stream);
      write("\nendstream\n");
    }
    write("endobj\n");
  };

  // Objects 1 and 2 are the catalogue and page list; each page then takes three.
  const first = (i: number) => 3 + i * 3;
  write("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(`<< /Type /Pages /Kids [${canvases.map((_, i) => `${first(i)} 0 R`).join(" ")}] /Count ${canvases.length} >>`);
  for (const [i, canvas] of canvases.entries()) {
    const jpeg = new Uint8Array(await (await toBlob(canvas, "image/jpeg", quality)).arrayBuffer());
    const page = pageFor(canvas.width, canvas.height);
    const content = encoder.encode(`q ${page.width} 0 0 ${page.height} 0 0 cm /Im0 Do Q`);
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
        `/Resources << /XObject << /Im0 ${first(i) + 1} 0 R >> >> /Contents ${first(i) + 2} 0 R >>`,
    );
    object(
      `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
      jpeg,
    );
    object(`<< /Length ${content.length} >>`, content);
  }

  const xref = length;
  write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) write(`${String(offset).padStart(10, "0")} 00000 n \n`);
  write(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
