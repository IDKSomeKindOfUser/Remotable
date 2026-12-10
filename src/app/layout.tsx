import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Remotable",
  description: "Remote tech jobs matched to your stack.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
