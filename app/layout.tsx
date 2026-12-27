import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import { AuthProvider } from '@/components/AuthContext';
import ThemeSync from '@/components/ThemeSync';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Niche Radar',
  description:
    'Private control plane for browsing discovered uploads, managing niches and keywords, tracking ideas, and calibrating discovery thresholds.',
  openGraph: {
    title: 'Niche Radar',
    description:
      'Private control plane for browsing discovered uploads, managing niches and keywords, tracking ideas, and calibrating discovery thresholds.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Niche Radar',
    description:
      'Private control plane for browsing discovered uploads, managing niches and keywords, tracking ideas, and calibrating discovery thresholds.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 antialiased transition-colors duration-150"
        suppressHydrationWarning
      >
        <ThemeSync />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
