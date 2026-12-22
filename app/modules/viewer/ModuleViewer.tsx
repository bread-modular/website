'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { VIEWER_MODULES, type ViewerSlug } from './modules';
import type { ModuleScene, ViewerView } from './scene';
import styles from './ModuleViewer.module.css';

const START: ViewerView = { exploded: false, back: false };
const TURN = Math.PI / 12;   // one press of an arrow key

// The module in 3D, with its real boards. three.js and the model load only in
// the browser; until then, and without WebGL, there are pictures of it.
export default function ModuleViewer({ slug }: { slug: ViewerSlug }) {
  return <Viewer key={slug} slug={slug} />;
}

function Viewer({ slug }: { slug: ViewerSlug }) {
  const viewerModule = VIEWER_MODULES[slug];
  const canvasRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ModuleScene | null>(null);
  const labelRefs = useRef<(HTMLElement | null)[]>([]);
  const viewRef = useRef(START);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [view, setView] = useState(START);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const container = canvasRef.current;
    if (!container) return;
    const abort = new AbortController();
    const close = () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    import('./scene')
      .then(({ createModuleScene }) => {
        if (abort.signal.aborted) return null;
        return createModuleScene(container, viewerModule, {
          signal: abort.signal,
          labels: labelRefs.current,
          onTouched: () => setTouched(true),
          onLost: () => {
            close();
            viewRef.current = { ...viewRef.current, back: false };
            setView(viewRef.current);
            setStatus('failed');
          },
        });
      })
      .then(scene => {
        if (!scene) return;
        if (abort.signal.aborted) {
          scene.dispose();
          return;
        }
        sceneRef.current = scene;
        if (viewRef.current !== START) scene.setView(viewRef.current);   // chosen while it was loading
        setStatus('ready');
      })
      .catch(() => {
        if (!abort.signal.aborted) setStatus('failed');
      });
    return () => {
      abort.abort();
      close();
    };
  }, [viewerModule]);

  function show(next: ViewerView) {
    viewRef.current = next;
    setView(next);
    sceneRef.current?.setView(next);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const scene = sceneRef.current;
    if (!scene || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowLeft') scene.rotate(-TURN, 0);
    else if (event.key === 'ArrowRight') scene.rotate(TURN, 0);
    else if (event.key === 'ArrowUp') scene.rotate(0, -TURN);
    else if (event.key === 'ArrowDown') scene.rotate(0, TURN);
    else if (event.key === '+' || event.key === '=') scene.zoom(0.85);
    else if (event.key === '-') scene.zoom(1 / 0.85);
    else if (event.key === 'Home') show(START);
    else return;
    event.preventDefault();
  }

  const ready = status === 'ready';
  const failed = status === 'failed';
  return (
    <section className={styles.viewer} aria-label={`${viewerModule.name} in 3D`}>
      {!ready && [viewerModule.poster, viewerModule.explodedPoster].map((src, i) => (
        // The second picture is needed only without WebGL
        (i === 0 || failed) && (
          <Image
            key={src}
            src={src}
            alt={i ? viewerModule.inside : viewerModule.description}
            fill
            sizes="(max-width: 900px) 100vw, 640px"
            preload={i === 0}
            className={`${i ? styles.posterExploded : styles.poster} ${Boolean(i) === (failed && view.exploded) ? '' : styles.hidden}`}
          />
        )
      ))}

      <div
        ref={canvasRef}
        className={`${styles.canvas} ${ready ? styles.ready : ''}`}
        role="application"
        aria-roledescription="3D model"
        aria-label={`${view.exploded ? viewerModule.inside : viewerModule.description}. Arrow keys turn it, plus and minus zoom, Home resets.`}
        tabIndex={ready ? 0 : -1}
        aria-hidden={!ready}
        onKeyDown={onKeyDown}
      />

      <div className={styles.labels} aria-hidden="true">
        {ready && viewerModule.labels.map((label, i) => (
          <div key={label.layer} ref={element => { labelRefs.current[i] = element; }} className={styles.label}>
            <span><strong>{label.name}</strong> <small>{label.detail}</small></span>
          </div>
        ))}
      </div>

      {status === 'loading' && (
        <p className={styles.note} role="status"><span className={styles.spinner} aria-hidden="true" />Loading 3D</p>
      )}
      {failed && <p className={styles.note} role="status">Pictures only: 3D needs WebGL</p>}

      <div className={styles.bar}>
        <div className={styles.modes} role="group" aria-label="View">
          <button type="button" aria-pressed={!view.exploded} onClick={() => show({ ...view, exploded: false })}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5 16.5 6v8L10 17.5 3.5 14V6zM3.5 6 10 9.5 16.5 6M10 9.5v8" /></svg>
            Assembled
          </button>
          <button type="button" aria-pressed={view.exploded} onClick={() => show({ ...view, exploded: true })}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 1.8 6.5 3.1L10 8 3.5 4.9zM3.5 10l6.5 3.1L16.5 10M3.5 15l6.5 3.1 6.5-3.1" /></svg>
            Exploded
          </button>
        </div>
        {ready && !touched && <p className={styles.hint}>Drag to rotate</p>}
        {!failed && (
          <div className={styles.tools} role="group" aria-label="Camera">
            <button type="button" className={styles.wide} disabled={!ready} onClick={() => sceneRef.current?.zoom(1 / 0.8)} aria-label="Zoom out" title="Zoom out">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10h11" /></svg>
            </button>
            <button type="button" className={styles.wide} disabled={!ready} onClick={() => sceneRef.current?.zoom(0.8)} aria-label="Zoom in" title="Zoom in">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10h11M10 4.5v11" /></svg>
            </button>
            <button
              type="button"
              className={styles.flip}
              disabled={!ready}
              onClick={() => show({ ...view, back: !view.back })}
            >
              {view.back ? 'Front' : 'Back'}<span className={styles.srOnly}> view</span>
            </button>
            <button type="button" disabled={!ready} onClick={() => show(START)} aria-label="Reset the view" title="Reset">
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.2 8.2A6.2 6.2 0 1 1 3.8 11M4 4v4.4h4.4" /></svg>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
