import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "DealForge AI | Real Estate Intelligence",
  description: "Discover and analyze source-attributed real estate opportunities with DealForge AI."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
