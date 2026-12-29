/** Local visual evidence for the Canvas, Web Audio and layout measurements. */
import { useEffect, useRef } from 'react';
import { HALF, PLOT, STROKE } from './constants';
import type { Dimensions, Preview } from './_checks';
import lab from './lab.module.css';

/** Copy pixels rather than re-running the test on render or creating an image URL. */
function Specimen({ image }: { /** First readback for this run. */ image: ImageData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    try {
      ref.current?.getContext('2d')?.putImageData(image, 0, 0);
    } catch {
      // The textual comparison remains available if a browser later blocks drawing.
    }
  }, [image]);
  return (
    <canvas
      ref={ref}
      width={image.width}
      height={image.height}
      role="img"
      aria-label="Canvas readback of the Oya mark and sample letters"
    />
  );
}

/** Plot each uniformly spaced sample against its distance from the silent center line. */
function Waveform({ samples }: { /** A downsampled offline tone. */ samples: number[] }) {
  const step = PLOT.width / (samples.length - 1);
  const points = samples.map((level, i) => `${i * step},${PLOT.mid - level * PLOT.amplitude}`).join(' ');
  return (
    <svg viewBox="0 0 360 120" role="img" aria-label="Waveform of the rendered tone, with peak and RMS in the report">
      <path d="M0 60 H360 M90 0 V120 M180 0 V120 M270 0 V120" stroke="var(--dark-control-edge)" strokeDasharray="3 5" />
      <polyline points={points} fill="none" stroke="var(--accent-fill)" strokeWidth={STROKE} />
    </svg>
  );
}

/** Both outlines use the larger extent so a viewport spanning two monitors still fits. */
function Outlines({ screen, viewport }: Extract<Preview, { /** Scaled screen diagram. */ kind: 'display' }>) {
  const width = Math.max(screen.width, viewport.width);
  const height = Math.max(screen.height, viewport.height);
  const scale = Math.min(
    (PLOT.width - PLOT.inset - PLOT.inset) / width,
    (PLOT.height - PLOT.inset - PLOT.inset) / height,
  );
  const rect = (size: Dimensions) => ({ width: size.width * scale, height: size.height * scale });
  return (
    <svg viewBox="0 0 360 120" role="img" aria-label="Screen in paper and viewport in lime drawn to the same scale">
      <g transform={`translate(${(PLOT.width - width * scale) * HALF} ${PLOT.inset})`} strokeWidth={STROKE}>
        <rect {...rect(screen)} fill="var(--night-soft)" stroke="var(--ivory)" />
        <rect
          {...rect(viewport)}
          stroke="var(--accent-fill)"
          strokeDasharray="6 3"
          fill="var(--accent-fill)"
          fillOpacity=".2"
        />
      </g>
    </svg>
  );
}

/** Show no placeholder chart in a denied or failed state. */
export function Evidence({ data }: { /** Only the latest run has a visual sample. */ data?: Preview }) {
  if (!data) return null;
  return (
    <figure className={lab.preview}>
      {data.kind === 'canvas' && <Specimen image={data.image} />}
      {data.kind === 'audio' && <Waveform samples={data.samples} />}
      {data.kind === 'display' && <Outlines {...data} />}
      <figcaption>
        {data.kind === 'canvas' && 'First drawing'}
        {data.kind === 'audio' && 'Offline waveform'}
        {data.kind === 'display' && 'Screen · Dashed viewport'}
      </figcaption>
    </figure>
  );
}
