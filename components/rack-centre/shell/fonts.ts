import { DM_Sans, Manrope } from "next/font/google";

const rackCentreSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-rc-sans",
  display: "swap",
});

const rackCentreDisplay = Manrope({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-rc-display",
  display: "swap",
});

export const rackCentreFontClass = `${rackCentreSans.variable} ${rackCentreDisplay.variable}`;
