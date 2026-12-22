'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { startDemo, type Demo, type Loop } from './SignalFlowAudio';
import { SceneDrawing } from './SignalFlowScenes';
import { SCENES, type SceneId } from './scenes';
import styles from './SignalFlow.module.css';

const STEP_TIME = 1500;
const STEP_TIME_SOUND = 3000;   // long enough to hear the dry mix before the effects come in

const EFFECTS: { loop: Loop; name: string }[] = [{ loop: 'a', name: 'Delay' }, { loop: 'b', name: 'Reverb' }];

export default function SignalFlow() {
  const [sceneId, setSceneId] = useState<SceneId>('local');
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [loops, setLoops] = useState<Record<Loop, boolean>>({ a: true, b: true });
  const demo = useRef<Demo | null>(null);
  const scene = SCENES.find(({ id }) => id === sceneId)!;
  const sound = sceneId === 'local';

  function stop() {
    demo.current?.stop();
    demo.current = null;
    setPlaying(false);
  }

  function play() {
    if (sound) {
      try {
        demo.current = startDemo();
      } catch {
        // no Web Audio in this browser: the path still plays
      }
    }
    setStep(0);
    setPlaying(true);
  }

  function choose(id: SceneId) {
    if (id === sceneId) return;
    stop();
    setSceneId(id);
  }

  // The path lights up step by step, then keeps flowing until Stop
  useEffect(() => {
    if (!playing || step >= scene.steps.length - 1) return;
    const timer = setTimeout(() => setStep(step + 1), sound ? STEP_TIME_SOUND : STEP_TIME);
    return () => clearTimeout(timer);
  }, [playing, step, scene, sound]);

  // The effects are heard once their returns light up
  useEffect(() => {
    for (const { loop } of EFFECTS) demo.current?.setReturn(loop, loops[loop] && step >= 2);
  }, [playing, step, loops]);

  // Nothing plays on in a hidden tab or after leaving the page
  useEffect(() => {
    const hide = () => {
      if (!document.hidden) return;
      demo.current?.stop();
      demo.current = null;
      setPlaying(false);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      demo.current?.stop();
      demo.current = null;
    };
  }, []);

  return (
    <div className={styles.flow} data-scene={sceneId} data-playing={playing}>
      <div className={styles.scenes} role="group" aria-label="Ways to use the Multi Mix">
        {SCENES.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={id === sceneId} onClick={() => choose(id)}>{name}</button>
        ))}
      </div>

      <div className={styles.stage}>
        <SceneDrawing scene={scene} playing={playing} step={step} loops={loops} />
      </div>

      <div className={styles.info}>
        <div className={styles.controls}>
          <button type="button" className={styles.play} data-playing={playing} onClick={playing ? stop : play}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d={playing ? 'M3 3H13V13H3Z' : 'M4 2L14 8L4 14Z'} /></svg>
            {playing ? 'Stop' : sound ? 'Play with sound' : 'Play the path'}
          </button>
          {sound && (
            <div className={styles.effects} role="group" aria-label="Effects in the mix">
              {EFFECTS.map(({ loop, name }) => (
                <button key={loop} type="button" aria-pressed={loops[loop]} onClick={() => setLoops({ ...loops, [loop]: !loops[loop] })}>
                  <span aria-hidden="true" />{name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div aria-live="polite">
          <h3>{scene.lead}</h3>
          <ol className={styles.steps}>
            {scene.steps.map(({ kind, text, link }, i) => (
              <li key={text} className={styles[kind]} data-lit={!playing || i <= step}>
                <span className={styles.number} aria-hidden="true">{i + 1}</span>
                <span>{link && <><Link href={link.href}>{link.label}</Link> </>}{text}</span>
                <small>{kind === 'midi' ? 'MIDI' : 'Audio'}</small>
              </li>
            ))}
          </ol>
        </div>

        {scene.note && sceneId !== 'sends' && <p className={styles.note}>{scene.note}</p>}

        {scene.mapping && (
          <div className={styles.mapping}>
            <table>
              <caption>Mapping example</caption>
              <tbody>
                {scene.mapping.map(({ control, sends, to }) => (
                  <tr key={control}><th scope="row">{control}<small>{sends}</small></th><td aria-hidden="true">→</td><td>{to}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {sceneId === 'sends' && (
          <div className={styles.settings}>
            <strong className={styles.instruction}>{scene.note}</strong>
            {['A', 'B'].map((name, i) => (
              <p key={name}>
                <span>Return {name} source<small>USB out {3 + i}</small></span>
                <span className={styles.choice}>
                  <span>Jack</span><strong>USB<span className={styles.hidden}> selected</span></strong><span>Both</span>
                </span>
              </p>
            ))}
            <Link href="/firmwares/multi-mix">Open the settings page <span aria-hidden="true">→</span></Link>
          </div>
        )}
      </div>
    </div>
  );
}
