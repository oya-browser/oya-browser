/** Reports carry plain, copyable fields and optional preview data kept only for the current run. */
/** Dimensions use the browser's CSS pixels. */
export type Dimensions = {
  /** Horizontal extent. */
  width: number;
  /** Vertical extent. */
  height: number;
};

/** Retain just enough of a measurement to show it beside the text. */
export type Preview =
  | {
      /** A specimen read back from the canvas. */ kind: 'canvas';
      /** Original sample for a faithful preview. */ image: ImageData;
    }
  | { /** A reduced mono signal. */ kind: 'audio'; /** Uniformly spaced values. */ samples: number[] }
  | {
      /** Two outlines share one scale. */ kind: 'display';
      /** Device-reported screen. */ screen: Dimensions;
      /** Page's inner area. */ viewport: Dimensions;
    };

/** Each position in values corresponds to the same position in the check's labels. */
export type Measurement = {
  /** The row values in order. */
  values: string[];
  /** Numeric samples in collection order, in milliseconds. */
  trace?: number[];
  /** Present only on checks with a displayable measurement. */
  preview?: Preview;
};
