import type { Metadata } from "next";
import { ThemePicker } from "@/features/account/components/device-settings";

export const metadata: Metadata = { title: "Appearance" };

export default function AppearancePage() {
  return (
    <>
      <h2 className="mb-1 font-serif text-2xl">Appearance</h2>
      <p className="mb-6 text-sm text-muted-foreground">Saved in this browser.</p>
      <ThemePicker />
    </>
  );
}
