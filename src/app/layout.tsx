import type { Metadata, Viewport } from 'next';
import { RootProvider } from 'fumadocs-ui/provider/next';
import '@fontsource-variable/noto-sans-thai';
import './globals.css';
import './club-pages.css';
import { OG_IMAGE, SITE } from '@/lib/site';
import { JsonLd } from '@/components/JsonLd';
import { siteSchema } from '@/lib/schema';
import { TauriDesktopRuntime } from '@/studio/TauriDesktopRuntime';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} | ${SITE.school} — เรียนและฝึกบินโดรน`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: [...SITE.keywords],
  authors: [{ name: SITE.fullName, url: SITE.url }],
  creator: SITE.fullName,
  publisher: SITE.school,
  category: 'education',
  alternates: { canonical: '/', languages: { 'th-TH': '/' } },
  icons: {
    icon: [{ url: '/icon.png', type: 'image/png', sizes: '512x512' }],
    apple: [{ url: '/apple-icon.png', type: 'image/png', sizes: '180x180' }],
  },
  openGraph: { type: 'website', locale: SITE.locale, siteName: SITE.name, url: SITE.url, title: SITE.fullName, description: SITE.description, images: [OG_IMAGE] },
  twitter: { card: 'summary_large_image', title: SITE.fullName, description: SITE.description, images: [OG_IMAGE.url] },
  robots: SITE.isProduction
    ? { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } }
    : { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION, other: process.env.BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } : undefined },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#27272a' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body>
        <JsonLd data={siteSchema()} />
        {/* hotKey false: Fumadocs toggles the theme on a bare "d", which swallows that letter in the code editor. */}
        <RootProvider
          i18n={{ translations: {
            'Search(search trigger)': 'ค้นหาบทเรียน',
            'Open Search(search trigger)(aria-label)': 'ค้นหาบทเรียน',
            'Search(search dialog)': 'ค้นหาบทเรียน',
            'Close Search(search dialog)(aria-label)': 'ปิดการค้นหา',
            'No results found(search dialog)': 'ไม่พบผลการค้นหา',
            'On this page(table of contents)': 'ในบทนี้',
            'Next Page(pagination)': 'บทถัดไป',
            'Previous Page(pagination)': 'บทก่อนหน้า',
          } }}
          theme={{ attribute: 'class', defaultTheme: 'system', enableSystem: true, hotKey: false }}
        >
          <TauriDesktopRuntime />
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
