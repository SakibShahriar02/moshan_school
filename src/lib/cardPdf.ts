/**
 * Per-student report-card PDFs for the ZIP download.
 *
 * Each rendered card element is captured with html-to-image (the
 * browser's own layout/text engine, so Bengali shaping and glyph
 * placement match Chrome print) and
 * placed on an A4 page with jsPDF. Both libraries load lazily so the
 * main bundle stays lean; they are only fetched when a ZIP download
 * starts.
 */

export interface CardPdfNameParts {
  studentName: string
  roll: number
  sectionName: string
  examName: string
  examYear?: string
  /**
   * Section-wise merit rank. When provided (null = unranked), the
   * filename starts with "<Section>-<rank>" so an extracted ZIP
   * folder sorts in merit order, matching Print all. Omit it to
   * keep the plain student-first name.
   */
  meritPosition?: number | null
}

/** Characters Windows/macOS reject in file names. */
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim()
}

/**
 * One PDF per student, named by student, exam and year, e.g.
 * "Samira Khatun - Roll 02 - Section B - Pre-selection Examination 2026.pdf".
 * Roll + section ride along so two students with the same name in one
 * zip never collide. With a merit rank the name leads with
 * "<Section>-<rank>" ("B-01 - Samira Khatun - ..."): the ZIP archive
 * already stores cards in merit order, but file explorers sort an
 * extracted folder by name, and the prefix keeps that folder in
 * merit order too. Unranked students sort last in their section.
 */
export function cardPdfFileName(p: CardPdfNameParts): string {
  const roll = String(p.roll).padStart(2, '0')
  const exam = p.examYear ? `${p.examName} ${p.examYear}` : p.examName
  const meritPrefix = p.meritPosition === undefined
    ? ''
    : `${p.sectionName}-${p.meritPosition == null ? 'ZZ' : String(p.meritPosition).padStart(2, '0')} - `
  return sanitizeFileName(`${meritPrefix}${p.studentName} - Roll ${roll} - Section ${p.sectionName} - ${exam}.pdf`)
}

export function cardZipFileName(examName: string, examYear: string | undefined, className: string, sectionName: string): string {
  const scope = [className || 'All classes', sectionName ? `Section ${sectionName}` : 'All sections'].join(' - ')
  const exam = examYear ? `${examName} ${examYear}` : examName
  return sanitizeFileName(`Report Cards - ${exam} - ${scope}.zip`)
}

/**
 * Render one card element to a one-page A4 PDF matching the
 * printed card's geometry exactly (see measurements below).
 */
export async function elementToPdfBytes(el: HTMLElement): Promise<Uint8Array> {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
  // Capture at the PRINT layout geometry measured from the school's
  // printed card (Chrome print-to-PDF): the card occupies 181mm of the
  // 210mm page (684 CSS px at 96dpi), table starting 20.8mm from the
  // left edge and spanning 168.6mm, card top at 14.5mm. The card is
  // temporarily restyled to that exact layout (684px, print padding)
  // and rendered with the browser's own text/layout engine
  // (html-to-image, SVG foreignObject) — the same engine Chrome print
  // uses, so Bengali glyph placement, wrapping, row heights and gaps
  // match the printed card. (html2canvas was tried first: it places
  // Bengali text with its own baseline math, shifting titles by
  // several mm against print.)
  // Capture a clone laid out in a real 684px-wide offscreen holder.
  // Restyling the on-screen card in place was not enough: the capture
  // library copied computed styles from the wider screen layout, so
  // the clone laid out at 794px inside a 684px canvas and the right
  // side (grading table, point/GPA columns) was clipped. A clone in
  // a 684px holder lays out at print width from the start.
  const holder = document.createElement('div')
  holder.style.cssText = 'position:absolute;left:-9999px;top:0;width:684px;'
  const clone = el.cloneNode(true) as HTMLElement
  Object.assign(clone.style, {
    width: '684px', maxWidth: '684px', padding: '8px 24px',
    margin: '0', boxShadow: 'none', borderRadius: '0',
  })
  holder.appendChild(clone)
  document.body.appendChild(holder)
  let canvas: HTMLCanvasElement
  try {
    canvas = await toCanvas(clone, { pixelRatio: 2, backgroundColor: '#ffffff', width: 684, height: clone.scrollHeight })
  } finally {
    holder.remove()
  }
  const img = canvas.toDataURL('image/jpeg', 0.92)
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const pageW = 210, pageH = 297
  const imgW = 181 // printed card width on the A4 page
  const x = (pageW - imgW) / 2 // 14.5mm side margins, as printed
  const y = 14.5 // printed card top edge
  const imgH = (canvas.height / canvas.width) * imgW
  // The card fits one A4 page; if a taller card ever exceeds the
  // remaining height, scale it down rather than spilling over.
  const maxH = pageH - y - 8
  const h = Math.min(imgH, maxH)
  const w = imgH > maxH ? (canvas.width / canvas.height) * maxH : imgW
  pdf.addImage(img, 'JPEG', x, y, w, h)
  return new Uint8Array(pdf.output('arraybuffer'))
}
