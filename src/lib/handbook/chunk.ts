// Split a handbook into small sections ("chunks") for search.
// Pure function (no server code), so it's easy to test.
//
// - Headings start a new chunk and become its `section` name.
// - Long sections are split at paragraph or sentence boundaries, about 1,000 characters each.
// - The next piece repeats the last sentence of the previous one (overlap), so an answer
//   that sits on the border isn't cut in half.

export type Chunk = { section: string | null; content: string };

const TARGET = 1000; // characters per chunk, roughly 200 words
const MAX = 1500;

// Does this line look like a heading? Markdown "#", numbered ("3.", "3.2", "Article 12",
// "Neni 5"), or a short line in Title Case / CAPITALS without a full stop at the end.
export function isHeading(line: string) {
  const t = line.trim();
  if (!t || t.length > 90) return false;
  if (/^#{1,6}\s+\S/.test(t)) return true;
  if (/[.,;:!?]$/.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 10) return false;
  if (
    /^(\d+(\.\d+)*\.?|[IVX]+\.|article|section|chapter|neni|kapitulli|seksioni)\s+\S/i.test(
      t,
    )
  )
    return true;
  const capitalised = words.filter((w) => /^[A-ZÇË0-9]/.test(w)).length;
  return words.length <= 6 && capitalised / words.length >= 0.75;
}

const cleanHeading = (line: string) =>
  line
    .trim()
    .replace(/^#{1,6}\s+/, "")
    .replace(/\\([^\\])/g, "$1");

// Split a long text into pieces at sentence ends, each at most MAX characters.
function splitLong(text: string): string[] {
  if (text.length <= MAX) return [text];
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + s).length > TARGET && cur) {
      out.push(cur.trim());
      cur = "";
    }
    cur += s;
    while (cur.length > MAX) {
      out.push(cur.slice(0, MAX).trim());
      cur = cur.slice(MAX);
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const lastSentence = (text: string) => {
  const m = text.match(/[^.!?]+[.!?]+\s*$/);
  const s = (m ? m[0] : text.slice(-150)).trim();
  return s.length <= 200 ? s : s.slice(-200);
};

export function chunkText(raw: string): Chunk[] {
  const text = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\\([*_#\-.()[\]!])/g, "$1") // markdown escapes from Word conversion
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) return [];

  // Paragraphs are separated by blank lines; a heading on its own line is its own paragraph.
  const blocks: string[] = [];
  for (const para of text.split(/\n\s*\n/)) {
    let buffer: string[] = [];
    for (const line of para.split("\n")) {
      if (isHeading(line)) {
        if (buffer.length) blocks.push(buffer.join(" "));
        blocks.push("\u0000" + cleanHeading(line)); // \0 marks a heading
        buffer = [];
      } else if (line.trim()) {
        buffer.push(line.trim());
      }
    }
    if (buffer.length) blocks.push(buffer.join(" "));
  }

  const chunks: Chunk[] = [];
  let section: string | null = null;
  let current = "";
  const flush = () => {
    const c = current.trim();
    if (c)
      for (const piece of splitLong(c))
        chunks.push({ section, content: piece });
    current = "";
  };

  for (const block of blocks) {
    if (block.startsWith("\u0000")) {
      flush();
      section = block.slice(1);
      continue;
    }
    if (current && (current + "\n\n" + block).length > TARGET) {
      const overlap = lastSentence(current);
      flush();
      current = overlap + " ";
    }
    current += (current ? "\n\n" : "") + block;
  }
  flush();
  return chunks;
}
