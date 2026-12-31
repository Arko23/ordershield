import type { Metadata } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";

import { Providers } from "@/components/Providers";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "OrderShield — F-Commerce Order Ops & COD Fraud Shield",
  description:
    "Multi-tenant B2B F-Commerce order operations, atomic inventory locking, and COD fraud-shield platform built for high-velocity Bangladeshi shops.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full bg-[#000000] text-[#FAFAFA] font-sans selection:bg-[#FFD600] selection:text-[#000000]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
