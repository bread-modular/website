'use client';

import AppHost from '../AppHost';
import run from './app.js';
import markup from './markup';
import style from './style';

// The MULTI-MIX settings page, written in this repo and run like the 32bit
// Master's (AppHost: shadow root, scoped listeners and timers). Loaded only
// when the firmware is opened (FirmwareApp.tsx).
export default function MultiMixApp({ className }: { className?: string }) {
  return <AppHost style={style} markup={markup} run={run} className={className} />;
}
