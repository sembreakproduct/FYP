import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  webpack: (config) => {
    // pdfjs-dist 3.11.x ships a UMD bundle that contains a Node-only
    // `require("canvas")` branch used for server-side rendering. We only
    // use pdf.js in the browser (via dynamic import in PdfPreview), so
    // tell webpack to treat `canvas` as external — it will never execute
    // that branch at runtime, but the static require would otherwise fail
    // to resolve during compilation.
    config.externals = config.externals || [];
    if (Array.isArray(config.externals)) {
      config.externals.push({ canvas: "commonjs canvas" });
    }
    return config;
  },
};

export default nextConfig;

