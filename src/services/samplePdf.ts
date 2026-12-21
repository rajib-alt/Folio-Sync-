import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { AnnotationRecord, PdfDocumentMeta } from '../types';

export const SAMPLE_DOC_ID = 'doc_coastal_atlas_sample';

interface SamplePageContent {
  eyebrow: string;
  title: string;
  isPhotoPlate?: boolean;
  plateCaption?: string;
  paragraphs: string[];
  callout?: string;
  accent: [number, number, number];
}

const SAMPLE_PAGES: SamplePageContent[] = [
  {
    eyebrow: 'Field Monograph · Edition IV',
    title: 'Field Atlas of Coastal Botany',
    paragraphs: [
      'A pocket reference documenting intertidal flora, salt-spray lichens, and kelp bed ecosystems along rocky basalt shorelines. Formatted with both searchable field text and archival photo-plate specimens for offline study.',
      'Use this sample folio to try rectangle highlights on scanned photo plates, freehand ink marking, pinned text notes, instant full-text search across notes and pages, and range PDF export (such as pages 2–5).',
    ],
    callout: 'Tip: Switch to the Highlight or Ink tool and drag directly over any photo plate or paragraph.',
    accent: [0.106, 0.369, 0.388],
  },
  {
    eyebrow: 'Chapter 1 · Intertidal Zones',
    title: 'Salt-Spray Lichen Communities',
    isPhotoPlate: true,
    plateCaption: 'Plate 01 — Scanned specimen of maritime crustose lichen (Xanthoria parietina) on weathered basalt.',
    paragraphs: [
      'Above the high-water mark, where storm waves break into fine aerosol mist, crustose lichen colonies dominate exposed granite and basalt ledges. Their bright ochre pigmentation shields delicate photosynthetic symbionts from intense ultraviolet radiation.',
      'Field surveys confirm that lichen cover density increases sharply on north-facing crevices sheltered from midday drying winds. Note seasonal color shifts following winter fog periods.',
    ],
    accent: [0.76, 0.56, 0.16],
  },
  {
    eyebrow: 'Chapter 1 · Observation Log',
    title: 'Tidal Moisture & Substrate Notes',
    paragraphs: [
      'Basalt pores retain microscopic films of brackish water long after the retreating tide clears the shelf. This micro-habitat sustains bryophytes alongside pioneering yellow lichen patches.',
      'Recommended field recording sequence: photograph the quadrat at 1:10 scale, mark elevation above mean lower low water, and record wind direction before logging herbarium tags.',
      'For heavy scanned monographs exceeding 400 MB, FolioSync streams only the currently visible page range from local storage so phones stay fast and responsive offline.',
    ],
    callout: 'Key Metric: Typical coastal splash zone extends 3.2m to 6.8m above chart datum on exposed headlands.',
    accent: [0.106, 0.369, 0.388],
  },
  {
    eyebrow: 'Chapter 2 · Submerged Canopy',
    title: 'Giant Kelp & Holdfast Architecture',
    isPhotoPlate: true,
    plateCaption: 'Plate 02 — Archival scan of Macrocystis pyrifera holdfast anchored to cobble reef.',
    paragraphs: [
      'Below the low-tide horizon, kelp fronds form towering underwater forests reaching thirty meters toward sunlight. Unlike terrestrial tree roots, the holdfast extracts no nutrients from rock—it exists purely as a mechanical anchor against winter swell.',
      'Gas-filled pneumatocysts at the base of each blade keep photosynthetic tissue near the clear upper water column where turbidity remains lowest.',
    ],
    accent: [0.18, 0.48, 0.34],
  },
  {
    eyebrow: 'Chapter 2 · Ecological Notes',
    title: 'Current Patterns & Canopy Light',
    paragraphs: [
      'Sunlight attenuation inside a mature kelp stand drops by nearly 85 percent within four meters of the surface. Understory red algae adapt by concentrating phycoerythrin pigments tuned to blue-green wavelengths.',
      'During calm summer mornings, floating surface canopies calm surface chop and create sheltered nurseries for rockfish larvae and sea otter rafts.',
    ],
    accent: [0.18, 0.48, 0.34],
  },
  {
    eyebrow: 'Chapter 3 · Bluff Flora',
    title: 'Sea Thrift & Wind-Sculpted Cushions',
    isPhotoPlate: true,
    plateCaption: 'Plate 03 — Botanical plate scan of Armeria maritima cushion morphology.',
    paragraphs: [
      'Sea thrift builds dense hemispherical cushions pressed low against headland turf. Compact leaf geometry reduces aerodynamic drag during coastal gales while trapping humid boundary air around emerging flower stalks.',
      'Specialized salt glands along leaf margins excrete excess sodium absorbed from airborne spray, crystallizing into fine white flecks on dry afternoons.',
    ],
    accent: [0.68, 0.31, 0.28],
  },
  {
    eyebrow: 'Chapter 3 · Preservation',
    title: 'Pressed Specimen Mounting Protocol',
    paragraphs: [
      'Allow freshly gathered specimens to shed surface dew before placing between archival blotting sheets. Replace damp papers at 24-hour intervals for the first four days to preserve natural corolla color.',
      'Label every herbarium mount with latitude, elevation, substrate composition, and companion species observed within a two-meter radius.',
    ],
    accent: [0.68, 0.31, 0.28],
  },
  {
    eyebrow: 'Chapter 4 · Salt Marshes',
    title: 'Estuarine Cordgrass & Sediment Trapping',
    paragraphs: [
      'In sheltered bays where river silt meets incoming ocean tides, cordgrass stems slow water velocity and cause suspended mineral grains to settle around dense rhizome mats.',
      'Over decades, marsh plains elevate naturally alongside gradual sea-level variation, buffering adjacent shorelines against storm surge energy.',
    ],
    accent: [0.106, 0.369, 0.388],
  },
  {
    eyebrow: 'Chapter 4 · Transect Plate',
    title: 'Marsh Elevation Cross-Section',
    isPhotoPlate: true,
    plateCaption: 'Plate 04 — Scanned elevation profile from mudflat creek to upland coastal scrub.',
    paragraphs: [
      'Distinct botanical bands mirror slight changes in flooding duration. Pickleweed dominates mid-marsh flats where soil salinity peaks during late summer evaporation cycles.',
      'At the highest spring-tide berm, coyote brush and native bunchgrasses replace halophytes entirely.',
    ],
    accent: [0.22, 0.42, 0.56],
  },
  {
    eyebrow: 'Appendix A · Reference',
    title: 'Glossary of Intertidal Terms',
    paragraphs: [
      'Crustose lichen — Flat, tightly adhering lichen body indistinguishable from rock surface without magnification.',
      'Holdfast — Root-like attachment structure securing marine macroalgae to firm benthic substrates.',
      'Pneumatocyst — Buoyant gas bladder lifting kelp blades into sunlit surface waters.',
      'Halophyte — Salt-tolerant plant thriving in saline coastal soils and estuarine marshes.',
    ],
    accent: [0.106, 0.369, 0.388],
  },
  {
    eyebrow: 'Appendix B · Field Sync',
    title: 'Offline Study & Print Workflow',
    paragraphs: [
      'Store heavy PDF books once on Wi-Fi inside your local device library and Google Drive (FolioSync PDFs/). During field trips on mobile data, sync only lightweight JSON notes inside FolioSync PDFs/notes/.',
      'When preparing handouts or reading packets, open Print & Export and enter a focused range such as 2–5 or 1, 4, 8–10 to burn your annotations directly into a crisp printable PDF.',
    ],
    accent: [0.106, 0.369, 0.388],
  },
  {
    eyebrow: 'Appendix C · Index',
    title: 'Species & Plate Quick Index',
    paragraphs: [
      'Armeria maritima (Sea Thrift) — Page 6',
      'Basalt splash zone & bryophytes — Page 3',
      'Estuarine cordgrass & pickleweed — Pages 8–9',
      'Macrocystis pyrifera (Giant Kelp) — Pages 4–5',
      'Xanthoria parietina (Crustose Lichen) — Pages 2–3',
    ],
    accent: [0.106, 0.369, 0.388],
  },
];

function wrapParagraph(text: string, maxChars: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateSampleAtlas(): Promise<{
  meta: PdfDocumentMeta;
  blob: Blob;
  starterAnnotations: AnnotationRecord[];
}> {
  const pdf = await PDFDocument.create();
  const fontSerif = await pdf.embedFont(StandardFonts.TimesRoman);
  const fontSerifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const fontSans = await pdf.embedFont(StandardFonts.Helvetica);

  const pageW = 595; // A4 pt
  const pageH = 842;

  SAMPLE_PAGES.forEach((content, idx) => {
    const page = pdf.addPage([pageW, pageH]);
    const [ar, ag, ab] = content.accent;

    // Subtle archival paper wash
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
      color: rgb(0.992, 0.99, 0.98),
    });

    // Top fine hairline rule
    page.drawLine({
      start: { x: 56, y: pageH - 54 },
      end: { x: pageW - 56, y: pageH - 54 },
      thickness: 0.75,
      color: rgb(0.84, 0.83, 0.79),
    });

    page.drawText(content.eyebrow, {
      x: 56,
      y: pageH - 46,
      size: 9,
      font: fontSans,
      color: rgb(ar, ag, ab),
    });

    page.drawText(`${idx + 1} / ${SAMPLE_PAGES.length}`, {
      x: pageW - 92,
      y: pageH - 46,
      size: 9,
      font: fontSans,
      color: rgb(0.45, 0.44, 0.41),
    });

    // Title
    page.drawText(content.title, {
      x: 56,
      y: pageH - 102,
      size: 27,
      font: fontSerifBold,
      color: rgb(0.11, 0.11, 0.09),
    });

    let y = pageH - 134;

    // Simulated scanned photo plate box (ideal for demonstrating photo-PDF annotation!)
    if (content.isPhotoPlate) {
      const boxX = 56;
      const boxW = pageW - 112;
      const boxH = 260;
      const boxY = y - boxH;

      page.drawRectangle({
        x: boxX,
        y: boxY,
        width: boxW,
        height: boxH,
        color: rgb(0.94, 0.935, 0.91),
        borderColor: rgb(0.78, 0.76, 0.72),
        borderWidth: 1,
      });

      // Decorative archival botanical illustration shapes inside the scanned plate
      page.drawRectangle({
        x: boxX + 14,
        y: boxY + 14,
        width: boxW - 28,
        height: boxH - 52,
        color: rgb(ar * 0.22 + 0.74, ag * 0.22 + 0.74, ab * 0.22 + 0.72),
      });

      // Horizon bands / coastal silhouette
      for (let b = 0; b < 5; b++) {
        page.drawRectangle({
          x: boxX + 14,
          y: boxY + 14 + b * 18,
          width: boxW - 28,
          height: 12,
          color: rgb(ar, ag, ab),
          opacity: 0.12 + b * 0.05,
        });
      }

      // Stylized botanical specimen rings & lines
      const cx = boxX + boxW * 0.5;
      const cy = boxY + 118;
      for (let r = 0; r < 6; r++) {
        page.drawCircle({
          x: cx + Math.cos((r * Math.PI) / 3) * 44,
          y: cy + Math.sin((r * Math.PI) / 3) * 28,
          size: 16 + (r % 2) * 8,
          color: rgb(ar, ag, ab),
          opacity: 0.35 + (r % 3) * 0.12,
          borderColor: rgb(0.15, 0.14, 0.12),
          borderOpacity: 0.25,
          borderWidth: 0.8,
        });
      }
      page.drawCircle({
        x: cx,
        y: cy,
        size: 22,
        color: rgb(0.99, 0.98, 0.94),
        opacity: 0.9,
        borderColor: rgb(ar, ag, ab),
        borderWidth: 1.5,
      });

      // Calibration tick marks mimicking a scanned field plate
      for (let t = 0; t <= 10; t++) {
        const tx = boxX + 28 + t * ((boxW - 56) / 10);
        page.drawLine({
          start: { x: tx, y: boxY + 26 },
          end: { x: tx, y: boxY + (t % 5 === 0 ? 36 : 31) },
          thickness: 0.7,
          color: rgb(0.22, 0.21, 0.19),
        });
      }

      page.drawText('SCANNED SPECIMEN PLATE', {
        x: boxX + 28,
        y: boxY + boxH - 36,
        size: 7.5,
        font: fontSans,
        color: rgb(0.25, 0.24, 0.22),
      });

      if (content.plateCaption) {
        page.drawText(content.plateCaption.slice(0, 88), {
          x: boxX + 14,
          y: boxY + 18 - 10 + 14,
          size: 9,
          font: fontSerif,
          color: rgb(0.28, 0.27, 0.25),
        });
      }

      y = boxY - 34;
    }

    // Body prose
    for (const para of content.paragraphs) {
      const lines = wrapParagraph(para, 76);
      for (const line of lines) {
        page.drawText(line, {
          x: 56,
          y,
          size: 12.5,
          font: fontSerif,
          color: rgb(0.16, 0.15, 0.14),
        });
        y -= 20;
      }
      y -= 14;
    }

    // Quiet callout box
    if (content.callout) {
      y -= 8;
      const lines = wrapParagraph(content.callout, 68);
      const boxH = lines.length * 17 + 26;
      page.drawRectangle({
        x: 56,
        y: y - boxH + 10,
        width: pageW - 112,
        height: boxH,
        color: rgb(0.955, 0.95, 0.93),
        borderColor: rgb(0.84, 0.83, 0.79),
        borderWidth: 0.75,
      });
      let cy = y - 10;
      for (const line of lines) {
        page.drawText(line, {
          x: 72,
          y: cy,
          size: 10.5,
          font: fontSans,
          color: rgb(0.24, 0.23, 0.21),
        });
        cy -= 17;
      }
    }

    // Footer rule
    page.drawLine({
      start: { x: 56, y: 54 },
      end: { x: pageW - 56, y: 54 },
      thickness: 0.6,
      color: rgb(0.86, 0.85, 0.81),
    });
    page.drawText('FolioSync Sample Monograph — Offline & Printable Edition', {
      x: 56,
      y: 38,
      size: 8.5,
      font: fontSans,
      color: rgb(0.48, 0.47, 0.44),
    });
  });

  const bytes = await pdf.save();
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
  const now = Date.now();

  const meta: PdfDocumentMeta = {
    id: SAMPLE_DOC_ID,
    title: 'Field Atlas of Coastal Botany',
    fileName: 'field-atlas-coastal-botany.pdf',
    sizeBytes: blob.size,
    pageCount: SAMPLE_PAGES.length,
    lastPage: 2,
    lastOpenedAt: now,
    createdAt: now,
    updatedAt: now,
    isSample: true,
    hasLocalFile: true,
    indexedPages: 0,
    tags: ['botany', 'scanned plates', 'field guide'],
  };

  const starterAnnotations: AnnotationRecord[] = [
    {
      id: 'ann_sample_hl_1',
      docId: SAMPLE_DOC_ID,
      page: 2,
      type: 'highlight',
      color: 'amber',
      opacity: 0.34,
      x: 0.09,
      y: 0.525,
      width: 0.81,
      height: 0.048,
      title: 'Crustose lichen habitat',
      content: 'Bright ochre pigmentation shields photosynthetic symbionts from UV radiation.',
      createdAt: now - 3600000,
      updatedAt: now - 3600000,
    },
    {
      id: 'ann_sample_note_1',
      docId: SAMPLE_DOC_ID,
      page: 2,
      type: 'note',
      color: 'sage',
      opacity: 1,
      x: 0.72,
      y: 0.28,
      title: 'Photo plate field note',
      content: 'Compare lichen density on north-facing basalt cracks during winter fog.',
      tags: ['lichen', 'field'],
      createdAt: now - 1800000,
      updatedAt: now - 1800000,
    },
    {
      id: 'ann_sample_note_2',
      docId: SAMPLE_DOC_ID,
      page: 4,
      type: 'note',
      color: 'sky',
      opacity: 1,
      x: 0.28,
      y: 0.61,
      title: 'Holdfast mechanics',
      content: 'Remember: kelp holdfast is strictly a physical anchor, not a nutrient root.',
      tags: ['kelp'],
      createdAt: now - 900000,
      updatedAt: now - 900000,
    },
  ];

  return { meta, blob, starterAnnotations };
}
