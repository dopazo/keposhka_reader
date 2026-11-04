import { classLabels } from './labels';

/** Recuadro [izquierda, arriba, derecha, abajo]. */
export type Box = readonly [number, number, number, number];

/** Un carácter detectado. La lista de detecciones es la fuente de verdad de la traducción. */
export interface Detection {
  /** Recuadro normalizado [0, 1] sobre la copia de trabajo. */
  box: Box;
  /** Índice de clase (0-69), en el orden de `classLabels`. */
  cls: number;
  /** Confianza 0-1 (1.0 si `edited`). */
  conf: number;
  /** true si el usuario cambió la clase. */
  edited?: boolean;
}

export const labelOf = (d: Detection): string => classLabels[d.cls] ?? '?';

/** Palabra: índices de detecciones, de izquierda a derecha. */
export type Word = number[];
/** Línea: palabras de izquierda a derecha. Las líneas se ordenan de arriba abajo. */
export type TextLine = Word[];
