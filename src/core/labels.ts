/** Mapeo de las 70 clases del modelo a sus etiquetas (0-9, luego A-Z y a-z con los dígrafos intercalados). */
export const classLabels: readonly string[] = [
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  'A', 'a', 'B', 'b', 'C', 'c', 'CH', 'ch',
  'D', 'd', 'E', 'e', 'F', 'f', 'G', 'g', 'GH', 'gh',
  'H', 'h', 'I', 'i', 'J', 'j', 'K', 'k', 'L', 'l',
  'M', 'm', 'N', 'n', 'O', 'o', 'P', 'p', 'Q', 'q',
  'R', 'r', 'S', 's', 'SH', 'sh', 'T', 't', 'TH', 'th',
  'U', 'u', 'V', 'v', 'W', 'w', 'X', 'x', 'Y', 'y',
  'Z', 'z',
];

export const numClasses = 70;

/** Etiqueta para lectores de pantalla: "A mayúscula", "ch minúscula", "7". */
export function spokenLabel(label: string): string {
  if (label.toUpperCase() === label.toLowerCase()) return label;
  return label === label.toUpperCase() ? `${label} mayúscula` : `${label} minúscula`;
}

/** Los dígrafos usan caracteres especiales en la fuente Keposhka; el resto es mapeo directo. */
const digraphGlyphs: Record<string, string> = {
  CH: '(', ch: ')',
  GH: '\\', gh: '|',
  TH: '[', th: ']',
  SH: '{', sh: '}',
};

export function keposhkaChar(label: string): string {
  return digraphGlyphs[label] ?? label;
}

/** Orden del carrusel de referencia: mayúsculas, minúsculas y números (dígrafos en su posición alfabética). */
export const allLabelsOrdered: readonly string[] = [
  'A', 'B', 'C', 'CH', 'D', 'E', 'F', 'G', 'GH', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'SH', 'T', 'TH', 'U', 'V', 'W', 'X', 'Y', 'Z',
  'a', 'b', 'c', 'ch', 'd', 'e', 'f', 'g', 'gh', 'h', 'i', 'j', 'k', 'l', 'm',
  'n', 'o', 'p', 'q', 'r', 's', 'sh', 't', 'th', 'u', 'v', 'w', 'x', 'y', 'z',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
];
