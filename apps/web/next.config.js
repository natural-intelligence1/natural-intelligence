/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@natural-intelligence/db", "@natural-intelligence/design-tokens", "@natural-intelligence/ui", "@natural-intelligence/galaxy"],

  async redirects() {
    return [
      // Public practitioner-directory discovery is withdrawn. Someone arriving
      // at /directory is almost always looking for a practitioner to work with,
      // so NI Care is where they should land rather than a dead end.
      //
      // TEMPORARY (307), deliberately. W6 keeps the directory's future
      // commercialisation options open and allows selectively published
      // profiles after verification, so telling search engines the URL is gone
      // for good would be a stronger claim than the Founder has made.
      { source: '/directory',          destination: '/ni-care', permanent: false },
      { source: '/directory/:path*',   destination: '/ni-care', permanent: false },
    ]
  },
}

module.exports = nextConfig
