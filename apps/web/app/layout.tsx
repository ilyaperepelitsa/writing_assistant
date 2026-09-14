import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Writing Assistant",
  description: "Structured NLP writing assistant for controllable drafts and local rewrites"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
