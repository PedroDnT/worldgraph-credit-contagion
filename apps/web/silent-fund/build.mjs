import { readFile, writeFile } from "node:fs/promises"
import { build } from "vite"

const read = (name) => readFile(new URL(name, import.meta.url), "utf8")
const font = "../node_modules/@fontsource-variable/inter/"
const [bundle] = await build({
  configFile: false,
  envFile: false,
  publicDir: false,
  build: {
    write: false,
    minify: false,
    target: "es2022",
    lib: { entry: "silent-fund/app.js", formats: ["iife"], name: "SilentFund" },
  },
})
const data = await readFile(new URL(font + "files/inter-latin-wght-normal.woff2", import.meta.url))
const css = (await read("style.css")).replace("__INTER__", data.toString("base64"))
const license = await read(font + "LICENSE")
const script = bundle.output[0].code.replace(/<\/script/gi, "<\\/script")
const html = (await read("template.html"))
  .replace("__CSS__", () => css)
  .replace("__BUNDLE__", () => script)
  .replace("__LICENSE__", () => license)
const output = new URL("../public/The-Silent-Fund.html", import.meta.url)
if (process.argv.includes("--check")) {
  if ((await readFile(output, "utf8")) !== html)
    throw Error("Rebuild the offline file with pnpm --filter @worldgraph/web silent-fund")
} else await writeFile(output, html)
