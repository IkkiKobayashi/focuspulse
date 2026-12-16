import { useEffect, useState } from 'react';

const KEY = 'focuspulse-timer';
type State = { blockId: number | null; target: number; left: number; endAt: number | null; done: boolean };
const fresh = (blockId: number | null = null, target = 25): State => ({ blockId, target, left: target * 60, endAt: null, done: false });

let audio: AudioContext | null = null;
function beep() {
  try {
    if (audio) for (const delay of [0, 0.35, 0.7]) {
      const osc = audio.createOscillator();
      osc.connect(audio.destination);
      osc.frequency.value = 880;
      osc.start(audio.currentTime + delay);
      osc.stop(audio.currentTime + delay + 0.2);
    }
  } catch { /* audio unavailable */ }
}

function alarm() {
  beep();
  try {
    if ('Notification' in window && Notification.permission === 'granted') new Notification('Time’s up', { body: 'Your focus block has ended.' });
  } catch { /* some mobile browsers block these; the on-screen message still shows */ }
}

export function useTimer() {
  const [s, setS] = useState<State>(() => {
    try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? fresh(); } catch { return fresh(); }
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }, [s]);
  useEffect(() => {
    const end = s.endAt;
    if (!end) return;
    const tick = setInterval(() => setS((p) => (p.endAt ? { ...p, left: Math.max(0, Math.ceil((p.endAt - Date.now()) / 1000)) } : p)), 250);
    const finish = setTimeout(() => { setS((p) => ({ ...p, left: 0, endAt: null, done: true })); alarm(); }, Math.max(0, end - Date.now()));
    return () => { clearInterval(tick); clearTimeout(finish); };
  }, [s.endAt]);

  return {
    ...s,
    running: s.endAt !== null,
    select: (id: number | null, minutes: number, force = false) =>
      setS((p) => (!force && (p.endAt || (p.blockId === id && p.target === minutes)) ? p : fresh(id, minutes))),
    start: () => {
      try { audio ??= new AudioContext(); void audio.resume(); if (Notification.permission === 'default') void Notification.requestPermission(); } catch { /* unsupported */ }
      setS((p) => { if (p.endAt) return p; const left = p.left || p.target * 60; return { ...p, left, done: false, endAt: Date.now() + left * 1000 }; });
    },
    testSound: () => { try { audio ??= new AudioContext(); void audio.resume(); beep(); } catch { /* unsupported */ } },
    pause: () => setS((p) => ({ ...p, endAt: null })),
    reset: () => setS((p) => fresh(p.blockId, p.target)),
    clear: () => setS(fresh()),
  };
}
