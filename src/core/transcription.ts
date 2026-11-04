import { highConfidence, lowConfidence, lowQualityRedFraction } from './confidence';
import { labelOf, type Detection, type TextLine } from './types';

export const isLowConfidence = (d: Detection): boolean => !d.edited && d.conf < lowConfidence;

/**
 * Transcripción latina: una línea por `TextLine`, palabras separadas por espacio. Los dígrafos aparecen como su
 * etiqueta (`CH`, `sh`) y las detecciones de baja confianza llevan `?` detrás para no ocultar la incertidumbre.
 */
export function transcribe(detections: readonly Detection[], lines: readonly TextLine[]): string {
  return lines
    .map((line) =>
      line
        .map((word) =>
          word
            .map((i) => {
              const d = detections[i]!;
              return isLowConfidence(d) ? `${labelOf(d)}?` : labelOf(d);
            })
            .join(''),
        )
        .join(' '),
    )
    .join('\n');
}

/** Resumen verde / amarillo / rojo. Una detección editada cuenta como verde (confianza 1.0). */
export function qualitySummary(detections: readonly Detection[]) {
  let green = 0;
  let yellow = 0;
  let red = 0;
  for (const d of detections) {
    const c = d.edited ? 1 : d.conf;
    if (c > highConfidence) green++;
    else if (c >= lowConfidence) yellow++;
    else red++;
  }
  const total = green + yellow + red;
  const redFraction = total === 0 ? 0 : red / total;
  return {
    green,
    yellow,
    red,
    total,
    redFraction,
    isLowQuality: redFraction > lowQualityRedFraction,
    /** Todo verde (alta confianza o corregido): dispara el sello "APROBADO". */
    isApproved: total > 0 && yellow === 0 && red === 0,
  };
}
