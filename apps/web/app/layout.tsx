import type { Metadata, Viewport } from 'next';
import './style.css';
import './prototype.css';

export const metadata: Metadata = {
  title: 'Заявка № 853933',
  description:
    'Кабинет покупателя: ход заявки, товары, итог и счёт. Учебные данные, документы не предназначены для оплаты.',
  icons: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
};

export const viewport: Viewport = {
  themeColor: '#122b3d',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
