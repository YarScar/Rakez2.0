import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/fredoka";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/caveat";
import "@fontsource-variable/nunito";
import "./globals.css";
import "./scrapbook.css";
import "./midnight.css";
import "./whimsy.css";
import "./moonlit.css";
import { Nav } from "@/components/client";
import { Mascot } from "@/components/Mascot";
import { StickerDefs } from "@/components/Sticker";
import { quipFor } from "@/lib/quips";

export const metadata: Metadata = {
  title: { default: "Nook", template: "%s · Nook" },
  description: "A cozy command center for your time, tasks, money and job hunt.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff7ee" },
    { media: "(prefers-color-scheme: dark)", color: "#231a33" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <StickerDefs />
        <div className="sky" aria-hidden>
          <i className="s s1">✦</i><i className="s s2">✧</i><i className="s s3">✦</i><i className="s s4">✧</i><i className="s s5">✦</i>
        </div>
        <div className="shell">
          <aside className="side" aria-label="Main">
            <Link href="/" className="brand" aria-label="Nook home">
              <Mascot className="" />
              <b>nook</b>
            </Link>
            <Nav />
            <div className="spacer" />
            <p className="note hand">{quipFor(new Date().toISOString().slice(0, 10))}</p>
          </aside>
          <main className="main">{children}</main>
          <div className="peek" aria-hidden><Mascot mood="happy" /></div>
        </div>
      </body>
    </html>
  );
}
