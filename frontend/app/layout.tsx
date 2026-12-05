import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "UAdmit: University Admission Made Easy",
  description: "Prototype: pre-screening feedback on admission applications against the public requirements",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
