import "server-only";

// Read the text out of an uploaded handbook: PDF, Word (.docx), or plain text / Markdown.
export const HANDBOOK_TYPES = [".pdf", ".docx", ".txt", ".md"];
export const MAX_HANDBOOK_BYTES = 4 * 1024 * 1024; // 4 MB (Vercel accepts uploads up to ~4.5 MB)

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (name.endsWith(".pdf")) {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await pdfText(pdf, { mergePages: false });
    return (text as string[]).join("\n\n");
  }
  if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    // Word -> HTML keeps the headings; we turn them into "# Sick leave" lines,
    // which become the section names.
    const { value: html } = await mammoth.convertToHtml({
      buffer: Buffer.from(bytes),
    });
    return htmlToText(html);
  }
  if (name.endsWith(".txt") || name.endsWith(".md")) {
    return new TextDecoder("utf-8").decode(bytes);
  }
  throw new Error("Upload a PDF, Word (.docx), .txt or .md file.");
}

// Just enough HTML -> text for Word documents: headings become "# …", blocks become paragraphs.
function htmlToText(html: string) {
  return html
    .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, t) => `\n\n# ${t}\n\n`)
    .replace(/<\/(p|li|tr|table|ul|ol)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
