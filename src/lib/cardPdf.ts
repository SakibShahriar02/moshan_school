/**
 * Per-student report-card PDFs for the ZIP download.
 *
 * Each rendered card element is captured with html2canvas (the browser
 * shapes Bengali text itself, so the PDF matches the screen card) and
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
}

/** Characters Windows/macOS reject in file names. */
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim()
}

/**
 * One PDF per student, named by student, exam and year, e.g.
 * "Samira Khatun - Roll 02 - Section B - Pre-selection Examination 2026.pdf".
 * Roll + section ride along so two students with the same name in one
 * zip never collide.
 */
export function cardPdfFileName(p: CardPdfNameParts): string {
  const roll = String(p.roll).padStart(2, '0')
  const exam = p.examYear ? `${p.examName} ${p.examYear}` : p.examName
  return sanitizeFileName(`${p.studentName} - Roll ${roll} - Section ${p.sectionName} - ${exam}.pdf`)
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
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  // Capture at the PRINT layout geometry measured from the school's
  // printed card (Chrome print-to-PDF): the card occupies 181mm of the
  // 210mm page (684 CSS px at 96dpi), table starting 20.8mm from the
  // left edge and spanning 168.6mm, card top at 14.5mm. Capturing at
  // that exact layout width with the print padding (24px sides, 8px
  // top/bottom) reproduces the printed wrapping, row heights, gaps
  // and text placement; placing the image 181mm wide at 14.5mm makes
  // every landmark land where print puts it.
  const canvas = await html2canvas(el, {
    scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false,
    windowWidth: 684,
    onclone: (_doc, cloned) => {
      cloned.style.width = '684px'
      cloned.style.maxWidth = '684px'
      cloned.style.padding = '8px 24px'
      cloned.style.margin = '0'
      cloned.style.boxShadow = 'none'
      cloned.style.borderRadius = '0'
    },
  })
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
