/**
 * The paragraphs of a Word file, one line each: headings start with `#`s,
 * list rows with `- `. The line's number is its paragraph's address, the same
 * count everyone who checks a page uses, so a line can be looked up from the
 * page's code and its number.
 */
import { inflateRawSync } from "node:zlib";

const END_OF_DIRECTORY = 0x06054b50;
const DOCUMENT = "word/document.xml";

/** One file out of a zip, read from its directory. */
function unzip(zip: Buffer, name: string): Buffer {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new Error("That isn't a Word file.");
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const nameLength = zip.readUInt16LE(at + 28);
    const entry = zip.toString("utf8", at + 46, at + 46 + nameLength);
    if (entry === name) {
      const local = zip.readUInt32LE(at + 42);
      const start =
        local +
        30 +
        zip.readUInt16LE(local + 26) +
        zip.readUInt16LE(local + 28);
      const body = zip.subarray(start, start + zip.readUInt32LE(at + 20));
      return zip.readUInt16LE(at + 10) ? inflateRawSync(body) : body;
    }
    at +=
      46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error(`No ${name} in that file.`);
}

const unescape = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&amp;/g, "&");

export function docxLines(file: Buffer): string[] {
  const xml = unzip(file, DOCUMENT).toString("utf8");
  const lines: string[] = [];
  for (const [paragraph] of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) {
    const level = /<w:pStyle w:val="Heading(\d)"/.exec(paragraph)?.[1];
    const mark =
      (level ? `${"#".repeat(Number(level))} ` : "") +
      (/<w:numPr>/.test(paragraph) ? "- " : "");
    let text = "";
    for (const run of paragraph.matchAll(
      /<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:br[^>]*\/>|<w:tab\/>/g,
    ))
      text +=
        run[0].startsWith("<w:t>") || run[0].startsWith("<w:t ")
          ? unescape(run[1] ?? "")
          : run[0].startsWith("<w:br")
            ? "\n"
            : " ";
    for (const row of text.split("\n"))
      if (row.trim()) lines.push(mark + row.trim());
  }
  return lines;
}
