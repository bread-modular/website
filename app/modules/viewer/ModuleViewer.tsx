'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  const calloutRefs = useRef<(HTMLElement | null)[]>([]);
  const calloutRootRef = useRef<HTMLUListElement>(null);
  const viewRef = useRef(START);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [view, setView] = useState(START);
  const [options, setOptions] = useState({ blank: Boolean(viewerModule.blank), callouts: true, bank: 0, bankPressed: false });
  const optionsRef = useRef(options);
  const [touched, setTouched] = useState(false);

  const change = useCallback((next: Partial<typeof options>) => {
    const all = optionsRef.current = { ...optionsRef.current, ...next };
    setOptions(all);
    sceneRef.current?.setBlank(all.blank);
    sceneRef.current?.setCallouts(all.callouts);
    sceneRef.current?.setBank(all.bank);
  }, []);
  const nextBank = useCallback(() => {
    change({ bank: (optionsRef.current.bank + 1) % (viewerModule.banks?.length ?? 1), bankPressed: true });
  }, [change, viewerModule]);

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
          callouts: calloutRefs.current,
          calloutRoot: calloutRootRef.current,
          blank: optionsRef.current.blank,
          calloutsOn: optionsRef.current.callouts,
          bank: optionsRef.current.bank,
          onBank: nextBank,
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
        // Chosen while it was loading
        if (viewRef.current !== START) scene.setView(viewRef.current);
        scene.setBlank(optionsRef.current.blank);
        scene.setCallouts(optionsRef.current.callouts);
        scene.setBank(optionsRef.current.bank);
        setStatus('ready');
      })
      .catch(() => {
        if (!abort.signal.aborted) setStatus('failed');
      });
    return () => {
      abort.abort();
      close();
    };
  }, [viewerModule, nextBank]);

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
  const { banks } = viewerModule;
  const bank = banks?.[options.bank];
  const shown = options.blank && viewerModule.blank ? viewerModule.blank : viewerModule;   // the panel that is on
  return (
    <section className={`${styles.viewer} ${viewerModule.callouts ? styles.tall : ''}`} aria-label={`${viewerModule.name} in 3D`}>
      {!ready && [shown.poster, shown.explodedPoster].map((src, i) => (
        // The second picture is needed only without WebGL
        (i === 0 || failed) && (
          <Image
            key={src}
            src={src}
            alt={i ? shown.inside : shown.description}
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
        aria-label={`${view.exploded ? shown.inside : shown.description}. Arrow keys turn it, plus and minus zoom, Home resets.`}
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

      {!failed && viewerModule.callouts && (
        <ul ref={calloutRootRef} className={`${styles.callouts} ${ready ? '' : styles.hidden}`} aria-label="Controls">
          {viewerModule.callouts.map(({ id, name, detail, knob }, i) => (
            <li key={id} ref={element => { calloutRefs.current[i] = element; }}>
              {id === 'bank' && banks && bank ? (
                <button type="button" className={styles.callout} onClick={nextBank} title="Next bank" aria-label={`Bank button: bank ${bank.name}. Press for bank ${banks[(options.bank + 1) % banks.length].name}`}>
                  <strong>Bank<span className={styles.roomy}> button</span></strong>
                  <span className={styles.banks}>
                    {banks.map(other => <i key={other.name} className={other === bank ? styles.bankOn : ''}>{other.name}</i>)}
                  </span>
                </button>
              ) : (
                <span className={styles.callout}>
                  <strong className={knob === undefined ? '' : styles.roomy}>{name}</strong>
                  {knob === undefined || !bank
                    ? <small className={styles.roomy}>{detail}</small>
                    : <small><span className={styles.roomy}>Bank </span>{bank.name} · CC {bank.first + knob}</small>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {banks && bank && (
        <p className={styles.srOnly} role="status">
          {options.bankPressed ? `Bank ${bank.name}: knobs 1 to 4 send CC ${[0, 1, 2, 3].map(knob => bank.first + knob).join(', ')}` : ''}
        </p>
      )}

      {viewerModule.blank && (
        <div className={styles.topBar}>
          <div className={styles.modes} role="group" aria-label="Front panel">
            <button type="button" aria-pressed={options.blank} onClick={() => change({ blank: true })}>Blank<span className={styles.panelWord}> panel</span></button>
            <button type="button" aria-pressed={!options.blank} onClick={() => change({ blank: false })}>Labelled</button>
          </div>
          {ready && viewerModule.callouts && (
            <div className={styles.tools}>
              <button type="button" className={styles.calloutToggle} aria-pressed={options.callouts} onClick={() => change({ callouts: !options.callouts })}>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h11M10 5.5l4.5 4.5-4.5 4.5" /></svg>
                Callouts
              </button>
            </div>
          )}
        </div>
      )}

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
