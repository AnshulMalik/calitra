import type { Metadata, Viewport } from "next";
import { Noto_Serif_JP, Source_Serif_4 } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTimeZone, getTranslations } from "next-intl/server";
import "./globals.css";

const latin = Source_Serif_4({
  variable: "--font-latin",
  subsets: ["latin"],
  weight: ["400", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

// I18N-8: full Japanese coverage. Not preloaded: the browser fetches only the
// unicode-range slices a page actually uses.
const jp = Noto_Serif_JP({
  variable: "--font-jp",
  weight: ["400", "600"],
  preload: false,
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return {
    title: { default: `${t("brand")} · ${t("app")}`, template: `%s · ${t("brand")}` },
    description: t("common.metaDescription"),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f3f2f2",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const timeZone = await getTimeZone();
  return (
    <html lang={locale} className={`${latin.variable} ${jp.variable}`}>
      <body>
        <NextIntlClientProvider locale={locale} timeZone={timeZone}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
