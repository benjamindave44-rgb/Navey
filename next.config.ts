import type { NextConfig } from "next";

// Spot photos are served from Supabase Storage; derive the host from the
// configured project URL so this keeps working across environments.
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "15mb",
    },
  },
  images: {
    /**
     * Keep a resized photo for a year instead of re-making it every hour.
     *
     * Without this, Next follows whatever cache time the photo's host sends,
     * and Supabase Storage sends about an hour -- so the same coffee shop
     * photo was being resized again and again for as long as anyone kept
     * looking at it. Opening the admin listing grid alone re-processed every
     * thumbnail on the site once an hour. Resizes are metered, and that is
     * what took the allowance from a third to three quarters in twelve days.
     *
     * Safe here because uploaded photos get a unique random filename
     * (see src/lib/photo-upload.ts): a replaced photo arrives at a new
     * address, so nothing can be served stale.
     */
    minimumCacheTTL: 31536000,

    /**
     * Every width listed here is a separate resize of every photo, and the
     * defaults offer sixteen of them. These cover phones, tablets and
     * desktops with room to spare; the cost of the gaps is that a screen
     * occasionally gets a slightly wider image than it strictly needs, which
     * is a few kilobytes and invisible.
     */
    /**
     * Trimmed again, from seven widths to four.
     *
     * Every width is a separate billed resize of every photo, and the photo
     * count has grown from a few dozen to 906 -- so the ceiling moved from
     * "comfortable" to "most of the monthly allowance" without anything
     * changing in the code.
     *
     * What is actually asked for: 64 for the header logo, 256 for the
     * collection mosaic, 640 for every card and every phone, 1080 for a photo
     * on a desktop. 828 was never picked by any `sizes` on this site, and 1920
     * only by the lightbox, which now asks for the same width as the slider so
     * it reuses that resize instead of making a second one.
     *
     * The cost is a slightly soft photo on a very large monitor. The benefit
     * is roughly half the transformations, on a plan that has run out once.
     */
    deviceSizes: [640, 1080],
    imageSizes: [64, 256],

    remotePatterns: supabaseHost
      ? [
          {
            protocol: "https",
            hostname: supabaseHost,
            pathname: "/storage/v1/object/public/**",
          },
        ]
      : [],
  },
};

export default nextConfig;
