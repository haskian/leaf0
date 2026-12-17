/**
 * Write the report fonts as a stylesheet with inline data, before the style build.
 *
 * Each Latin, variable-weight font file becomes a base64 data URL, so the report
 * works offline from one file. The rules come from the Fontsource packages, so the
 * unicode and weight ranges stay exact. The output file is not in version control.
 */

import { file, write } from "bun";

/** A report font and the package that supplies it. */
interface Font {
  /** The Fontsource package in the variable-font scope of node_modules. */
  readonly package: string;
  /** The file name in the files folder of the package, also the comment of its rule. */
  readonly file: string;
  /** The license line that the compiled stylesheet keeps. */
  readonly notice: string;
}

const fonts: readonly Font[] = [
  {
    file: "newsreader-latin-wght-normal",
    notice:
      "Newsreader, Copyright 2020 The Newsreader Project Authors (https://github.com/productiontype/Newsreader)",
    package: "newsreader",
  },
  {
    file: "inter-latin-wght-normal",
    notice:
      "Inter, Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)",
    package: "inter",
  },
];

const license = "SIL Open Font License 1.1, https://openfontlicense.org";
const fontUrl = /url\([^)]*\)/u;

/**
 * Return the font-face rule of a font, with the font file inline.
 *
 * Throws when the package stylesheet has no rule for the font.
 */
async function fontFace(font: Font): Promise<string> {
  const folder = `${import.meta.dir}/node_modules/@fontsource-variable/${font.package}`;
  const css = await file(`${folder}/index.css`).text();
  const rule = new RegExp(
    String.raw`/\* ${font.file} \*/\s*(@font-face \{[^}]*\})`,
    "u",
  )
    .exec(css)
    ?.at(1);
  if (rule === undefined) {
    throw new Error(`No @font-face for ${font.file} in ${folder}/index.css`);
  }
  const bytes = await file(`${folder}/files/${font.file}.woff2`).arrayBuffer();
  const url = `url(data:font/woff2;base64,${Buffer.from(bytes).toString("base64")})`;
  // "/*!" keeps the notice through minification.
  return `/*! ${font.notice}. ${license} */\n${rule.replace(fontUrl, url)}\n`;
}

const faces = await Promise.all(fonts.map(fontFace));
await write(`${import.meta.dir}/fonts.generated.css`, faces.join("\n"));
