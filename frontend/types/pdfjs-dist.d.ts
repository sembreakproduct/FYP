// pdfjs-dist 3.11.x ships a UMD build without bundled typings for the direct
// /build/pdf import. We use it dynamically from a client component, so declare
// it as `any` to satisfy TypeScript.
declare module "pdfjs-dist/build/pdf";
