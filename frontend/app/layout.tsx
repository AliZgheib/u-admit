import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Public_Sans, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif", display: "swap" });

export const metadata: Metadata = {
  title: "UAdmit: University Admission Made Easy",
  description: "Pre-screening feedback on admission applications against the program's requirements",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en" className={`${sans.variable} ${serif.variable}`}>
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
