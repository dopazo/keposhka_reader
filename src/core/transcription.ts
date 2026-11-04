import { highConfidence, lowConfidence, lowQualityRedFraction } from './confidence';
import { labelOf, type Detection, type TextLine } from './types';

export const isLowConfidence = (d: Detection): boolean => !d.edited && d.conf < lowConfidence;

/**
 * Latin transcription: one line per `TextLine`, words separated by a space. Digraphs appear as their label (`CH`,
 * `sh`) and low-confidence detections are followed by `?` so the uncertainty is not hidden.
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

/** Green / yellow / red summary. An edited detection counts as green (confidence 1.0). */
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
    /** All green (high confidence or corrected): triggers the "APPROVED" stamp. */
    isApproved: total > 0 && yellow === 0 && red === 0,
  };
}
