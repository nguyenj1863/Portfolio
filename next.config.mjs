/** @type {import('next').NextConfig} */
const nextConfig = {
  // A separate build directory lets a second dev server (or a test build)
  // run beside `npm run dev` without the two overwriting each other's .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Old URLs keep working: the about, music and projects pages are now
  // tracks on the homepage, and the study app has a new slug.
  async redirects() {
    return [
      { source: '/about', destination: '/#about', permanent: true },
      { source: '/misc', destination: '/#about', permanent: true },
      { source: '/work', destination: '/#projects', permanent: true },
      { source: '/work/chiikawa', destination: '/work/study-pet', permanent: true },
    ];
  },
};

export default nextConfig;
