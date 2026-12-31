import type { Metadata, Viewport } from "next";
import "./globals.css";

/**
 * Root layout of the OP CHA franchise leads CRM. Every route belongs to the
 * CRM: / (the app), /crm (alias) and /lead-form (public lead form).
 */
export const metadata: Metadata = {
  title: "OP CHA — Franchise Leads CRM",
  description:
    "The OP CHA lead pipeline: step-by-step guided calls, visits and closing — with supervisor tracking and sales books.",
  applicationName: "OP CHA CRM",
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-background text-foreground">{children}</body>
    </html>
  );
}
