// E-book PDF delivery — built in the browser, exactly as in the original.
//
// After an e-book is bought, its delivery PDF is recorded as delivered to
// the buyer's account email. This builds that same one-page PDF in the
// browser so the buyer can download a copy from the confirmation screen
// and from their orders. It is a delivery/receipt PDF, not the book's
// full text.

import { money } from "./pricing";

function escapePdfText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/[^\x20-\x7E]/g, "");
}

function wrapLine(text: string, max = 68): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = (cur + " " + w).trim();
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export function downloadEbookPdf(
  book: { title: string; author: string },
  orderId: number,
  email: string,
  extra?: {
    storeSite?: string;
    cheapestPriceCents?: number;
    amountPaidCents?: number;
    paymentMethod?: string;
  },
): void {
  const rawLines: Array<{ text: string; size: number; gap: number }> = [
    { text: "Chapter & Verse", size: 22, gap: 30 },
    { text: "E-book PDF delivery", size: 13, gap: 22 },
    ...wrapLine(book.title).map((t) => ({ text: t, size: 18, gap: 24 })),
    { text: `by ${book.author}`, size: 12, gap: 20 },
    { text: `Order #${orderId}`, size: 11, gap: 18 },
    { text: `Delivered to: ${email}`, size: 11, gap: 18 },
    ...(extra?.storeSite
      ? [
          { text: `Bought from: ${extra.storeSite} (cheapest trusted site)`, size: 11, gap: 18 },
          ...(extra.cheapestPriceCents != null
            ? [{ text: `Paid at ${extra.storeSite}: ${money(extra.cheapestPriceCents)} from your transaction`, size: 11, gap: 18 }]
            : []),
          ...(extra.amountPaidCents != null
            ? [{ text: `You paid on our site: ${money(extra.amountPaidCents)}`, size: 11, gap: 18 }]
            : []),
          ...(extra.paymentMethod
            ? [{ text: `Transaction payment: ${extra.paymentMethod}`, size: 11, gap: 18 }]
            : []),
        ]
      : []),
    { text: "", size: 11, gap: 10 },
    ...wrapLine(
      "This PDF is your e-book delivery from Chapter & Verse. After your transaction, the money you paid bought this e-book from the cheapest trusted site named above, and this copy was delivered to your email account. Keep it with your order receipt.",
    ).map((t) => ({ text: t, size: 10, gap: 15 })),
    { text: "", size: 11, gap: 8 },
    ...wrapLine("Thank you for reading with us — your next chapter starts here.").map((t) => ({
      text: t,
      size: 10,
      gap: 15,
    })),
  ];
  let y = 760;
  let stream = "";
  for (const line of rawLines) {
    stream += `BT /F1 ${line.size} Tf 56 ${y} Td (${escapePdfText(line.text)}) Tj ET\n`;
    y -= line.gap;
  }
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  const blob = new Blob([pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${book.title.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "ebook"} - ebook.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
