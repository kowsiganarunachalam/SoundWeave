import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Phone Orchestra",
  description: "Turn your devices into a configurable multi-speaker audio system."
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
