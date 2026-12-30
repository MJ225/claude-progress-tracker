// Which files a link may open. A click hands the file to whatever the computer opens it with, so only kinds that are shown and never run count.

/** The endings of texts, code that no app runs by itself, pictures, documents, sound and film. Any other is not clickable: scripts, apps, installers, disk images, shortcuts. */
const SHOWN = new Set((
  'txt text md markdown mdx rst adoc tex bib log csv tsv json jsonl json5 ndjson yaml yml toml ini cfg conf xml xsd plist lock diff patch srt vtt ics '
  + 'js mjs cjs jsx ts mts cts tsx vue svelte astro css scss sass less html htm sql graphql gql proto swift kt java c h cc cpp cxx hpp hh m mm cs go rs scala dart ex zig sol tf hcl ipynb '
  + 'png jpg jpeg gif svg webp avif heic tif tiff bmp ico icns psd pdf rtf doc docx odt pages xls xlsx ods numbers ppt pptx odp key epub mp3 wav m4a mp4 mov webm'
).split(' '))

/**
 * Whether a file of this name is one to look at. A name without an ending is not: it may be a program, which opens in the
 * Terminal. A name that could be cut short at a # or a ?, or decoded once more, has to be fine then too.
 */
export function isShown(name: string): boolean {
  const ending = /[^.]\.([a-z\d]+)$/i.exec(name)?.[1]
  if (ending === undefined || !SHOWN.has(ending.toLowerCase())) return false
  const cut = /^(.*)[#?]/.exec(name)?.[1]
  if (cut !== undefined && cut.includes('.') && !isShown(cut)) return false
  const again = name.replace(/%([0-9a-f]{2})/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
  return again === name || (!again.includes('/') && isShown(again))
}
