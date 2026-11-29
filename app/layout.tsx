import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Prenotazioni CVA", template: "%s · Prenotazioni CVA" },
  description: "Prenota il campino o un evento scegliendo nome e giorno.",
  applicationName: "Prenotazioni CVA",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Prenotazioni CVA", statusBarStyle: "default" },
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#17263d", viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="it"><body>{children}</body></html>;
}
