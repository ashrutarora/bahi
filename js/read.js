/** Pulls positioned text out of a PDF. `pdfjs` is passed in so that the browser and the tests share this. */
export async function readPdf(pdfjs, bytes, askPassword) {
  const task = pdfjs.getDocument({ data: bytes, verbosity: 0, useSystemFonts: true });
  task.onPassword = async (reply, code) => {
    try { const p = await askPassword?.(code === pdfjs.PasswordResponses.INCORRECT_PASSWORD); reply(p ?? new Error('cancelled')); }
    catch (e) { reply(e); }
  };
  try {
    const doc = await task.promise, pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), { items } = await page.getTextContent();
      pages.push({ width: view.width, height: view.height, items: items.filter((i) => i.str).map((i) => {
        const t = pdfjs.Util.transform(view.transform, i.transform);
        return { s: i.str, x: t[4], y: t[5], w: i.width, h: Math.hypot(t[2], t[3]) || i.height || 8 };
      }) });
      page.cleanup();
    }
    return pages;
  } finally { task.destroy(); }
}
