/** @type {import('next').NextConfig} */
const nextConfig = {
  // A separate build directory lets a second dev server (or a test build)
  // run beside `npm run dev` without the two overwriting each other's .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The site serves its images as they are and never uses next/image, so its
  // resizing endpoint (/_next/image, public by default) stays off.
  images: { unoptimized: true },
  // Old URLs keep working: the record-player site's pages and case studies
  // now live at the stops of the stage.
  async redirects() {
    return [
      { source: '/about', destination: '/beyond', permanent: true },
      { source: '/misc', destination: '/beyond', permanent: true },
      { source: '/overview', destination: '/', permanent: true },
      { source: '/work', destination: '/study-pet', permanent: true },
      { source: '/work/chiikawa', destination: '/study-pet', permanent: true },
      { source: '/work/study-pet', destination: '/study-pet', permanent: true },
      { source: '/work/aasha', destination: '/aasha', permanent: true },
      { source: '/work/chromaticity', destination: '/chromaticity', permanent: true },
      { source: '/work/greenshift', destination: '/other/greenshift', permanent: true },
      { source: '/work/personal-website', destination: '/other/this-website', permanent: true },
    ];
  },
};

export default nextConfig;
