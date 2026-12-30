import '@fontsource/golos-text/400.css'; import '@fontsource/golos-text/600.css'; import '@fontsource/golos-text/800.css'; import '@fontsource/unbounded/800.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = { title: 'ShadowCut', description: 'ИИ-напарник для видео без лица', robots: { index: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="ru"><body>{children}</body></html>; }
