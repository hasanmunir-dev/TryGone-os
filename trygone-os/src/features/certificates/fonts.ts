// The certificate's two typefaces, served with the app so the canvas can use them.
import { Cormorant_Garamond, Plus_Jakarta_Sans } from "next/font/google";

const serif = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  preload: false,
});
const sans = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], preload: false });

export const FONT_FAMILIES = { serif: serif.style.fontFamily, sans: sans.style.fontFamily };

/**
 * Wait until the browser has the faces needed for this text. A certificate
 * must never be issued in a substitute font.
 */
export async function loadCertificateFonts(text: string) {
  const faces = [
    `500 16px ${FONT_FAMILIES.serif}`,
    `italic 500 16px ${FONT_FAMILIES.serif}`,
    `600 16px ${FONT_FAMILIES.serif}`,
    `700 16px ${FONT_FAMILIES.serif}`,
    `400 16px ${FONT_FAMILIES.sans}`,
    `500 16px ${FONT_FAMILIES.sans}`,
    `600 16px ${FONT_FAMILIES.sans}`,
    `700 16px ${FONT_FAMILIES.sans}`,
  ];
  // Upper-case forms are drawn too, and may sit in another font file.
  const sample = `${text}${text.toUpperCase()}Aa`;
  const loaded = await Promise.all(faces.map((face) => document.fonts.load(face, sample)));
  // Each list also holds a stand-in made from a system font, which always
  // "loads". Only the real typeface counts.
  const real = [FONT_FAMILIES.serif, FONT_FAMILIES.sans].map(firstFamily);
  if (loaded.some((list) => !list.some((face) => real.includes(firstFamily(face.family))))) {
    throw new Error("The certificate fonts didn't load. Check your connection and try again.");
  }
}

/** The first name in a CSS font-family list, without quotes. */
const firstFamily = (list: string) => list.split(",")[0].replace(/["']/g, "").trim();
