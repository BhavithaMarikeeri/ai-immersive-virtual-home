import { Howl } from 'howler';

function tone(freq: number, dur: number, volume = 0.2): string {
  const sr = 22050;
  const n = Math.floor(sr * dur);
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 40) * Math.exp((-3 * i) / n);
    data[i] = Math.sin((2 * Math.PI * freq * i) / sr) * volume * env * 32767;
  }
  const bytes = new Uint8Array(44 + data.length * 2);
  const view = new DataView(bytes.buffer);
  const write = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  write(0, 'RIFF');
  view.setUint32(4, 36 + data.length * 2, true);
  write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, data.length * 2, true);
  bytes.set(new Uint8Array(data.buffer), 44);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return `data:audio/wav;base64,${btoa(bin)}`;
}

const click = new Howl({ src: [tone(640, 0.06, 0.15)], volume: 0.35 });
const door = new Howl({ src: [tone(180, 0.18, 0.25)], volume: 0.4 });
const step = new Howl({ src: [tone(90, 0.05, 0.3)], volume: 0.25 });

let enabled = localStorage.getItem('aih-sound') === '1';

export function soundEnabled(): boolean {
  return enabled;
}
export function setSound(on: boolean) {
  enabled = on;
  localStorage.setItem('aih-sound', on ? '1' : '0');
}
export function playClick() { if (enabled) click.play(); }
export function playDoor() { if (enabled) door.play(); }
export function playStep() { if (enabled) step.play(); }
