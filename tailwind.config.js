/** @type {import('tailwindcss').Config} */
module.exports = {
  // the site's own CSS is src/styles/globals.css; Tailwind gives it the reset and `sr-only`
  content: ['./src/app/**/*.{ts,tsx}', './src/components/**/*.{ts,tsx}', './src/content/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
};
