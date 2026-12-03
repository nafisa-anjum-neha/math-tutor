import './globals.css';

export const metadata = {
  title: 'MathMate — AI Math & Engineering Tutor with Voice Explanations',
  description:
    'Upload up to 200 photos of math or engineering problems. MathMate solves them step by step and reads the explanation aloud, like a personal tutor.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
