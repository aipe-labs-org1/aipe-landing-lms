import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const mod = (src) => "data:text/javascript," + encodeURIComponent(src);
const STUBS = {
  "next/headers": mod(`export async function cookies() { const m = new Map(); return { get: (k) => m.has(k) ? { value: m.get(k) } : undefined, set: (k, v) => void m.set(k, v), delete: (k) => void m.delete(k) }; }`),
  "next/navigation": mod(`export const redirect = (u) => { throw new Error("redirect:" + u); }; export const notFound = () => { throw new Error("notFound"); };`),
};
const EXTS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

function withExt(file) {
  if (path.extname(file) && existsSync(file)) return file;
  for (const e of EXTS) if (existsSync(file + e)) return file + e;
  return null;
}

export async function resolve(specifier, context, next) {
  let file = null;
  if (specifier.startsWith("@/")) file = withExt(path.join(ROOT, specifier.slice(2)));
  else if (/^\.\.?\//.test(specifier) && context.parentURL?.startsWith("file:")) {
    file = withExt(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
  }
  if (file) return next(pathToFileURL(file).href, context);
  // Request-scoped Next APIs have no meaning outside a request; tests get inert stand-ins.
  if (specifier === "next/headers" || specifier === "next/navigation") return { url: STUBS[specifier], shortCircuit: true };
  return next(specifier, context);
}
