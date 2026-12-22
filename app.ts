import { demoClip, MAX_FILE_BYTES, readWave, writeWave, type Clip } from './wave';
import './style.css';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const field = (id: string) => byId<HTMLInputElement>(id);
const button = (id: string) => byId<HTMLButtonElement>(id);
const file = field('file'), startField = field('start'), endField = field('end');
const startSlide = field('start-slide'), endSlide = field('end-slide');
const play = button('play'), stopButton = button('stop'), drop = byId('drop');
const selected = document.querySelector<SVGRectElement>('#selected')!;
const peaks = document.querySelector<SVGPathElement>('#peaks')!;
const markers = document.querySelector<SVGPathElement>('#markers')!;

let clip: Clip | undefined, name = '', start = 0, end = 0, loadVersion = 0, playVersion = 0;
let context: AudioContext | undefined, audio: AudioBuffer | undefined, source: AudioBufferSourceNode | undefined;

const seconds = (frame: number) => `${(frame / clip!.rate).toFixed(4)} s`;
const say = (message: string) => { byId('message').textContent = message; };

function stop() {
  playVersion++;
  if (source) {
    source.stop();
    source.disconnect();
    source = undefined;
  }
  play.disabled = false;
  stopButton.disabled = true;
}

function drawWave(data: Clip) {
  const frames = data.channels[0].length;
  const columns = Math.min(300, frames);
  const path: string[] = [];
  for (let j = 0; j < columns; j++) {
    let min = 0, max = 0;
    const from = Math.floor(j * frames / columns), to = Math.floor((j + 1) * frames / columns);
    for (const channel of data.channels) {
      for (let i = from; i < to; i++) {
        min = Math.min(min, channel[i]);
        max = Math.max(max, channel[i]);
      }
    }
    path.push(`M${(j + .5) * 600 / columns},${58 - max * 54}V${58 - min * 54}`);
  }
  peaks.setAttribute('d', path.join(''));
}

function renderRange() {
  if (!clip) return;
  const n = clip.channels[0].length;
  const values = [[startField, startSlide, start], [endField, endSlide, end]] as const;
  for (const [number, range, current] of values) {
    const isStart = number === startField;
    number.min = range.min = String(isStart ? 0 : start + 1);
    number.max = range.max = String(isStart ? end - 1 : n);
    number.value = range.value = String(current);
    range.setAttribute('aria-valuetext', `${current} frames, ${seconds(current)}`);
  }
  byId('start-time').textContent = seconds(start);
  byId('end-time').textContent = seconds(end);
  byId('length').textContent = `${(end - start).toLocaleString()} frames / ${seconds(end - start)} selected`;
  const x1 = 600 * start / n, x2 = 600 * end / n;
  selected.setAttribute('x', String(x1));
  selected.setAttribute('width', String(x2 - x1));
  markers.setAttribute('d', `M${x1},0V116 M${x2},0V116`);
}

function show(data: Clip, filename: string) {
  stop();
  clip = data; name = filename; audio = undefined;
  start = 0; end = data.channels[0].length;
  byId('track').textContent = name;
  byId('format').textContent = `${data.channels.length === 1 ? 'MONO' : 'STEREO'} / ${data.rate / 1000} kHz`;
  byId('duration').textContent = seconds(end);
  byId('editor').hidden = false;
  drawWave(data);
  renderRange();
  say(`Loaded ${name}.`);
}

async function load(files: FileList | null) {
  const incoming = files?.[0];
  if (!incoming) return;
  const request = ++loadVersion;
  if (incoming.size > MAX_FILE_BYTES) { say('Choose a WAV smaller than 48 MiB.'); return; }
  try {
    const data = readWave(await incoming.arrayBuffer());
    if (request === loadVersion) show(data, incoming.name);
  } catch (error) {
    if (request === loadVersion) say(error instanceof Error ? error.message : 'Could not read this WAV.');
  }
}

file.addEventListener('change', () => { void load(file.files); file.value = ''; });
button('demo').addEventListener('click', () => { loadVersion++; show(demoClip(), 'Bench Groove'); });
drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', event => { if (!drop.contains(event.relatedTarget as Node | null)) drop.classList.remove('over'); });
drop.addEventListener('drop', event => { event.preventDefault(); drop.classList.remove('over'); void load(event.dataTransfer?.files ?? null); });
window.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
window.addEventListener('drop', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });

function setPoint(input: HTMLInputElement, isStart: boolean) {
  if (!clip) return;
  const value = input.valueAsNumber;
  if (!Number.isFinite(value)) { renderRange(); say('Enter a whole frame number.'); return; }
  stop();
  if (isStart) start = Math.min(end - 1, Math.max(0, Math.round(value)));
  else end = Math.max(start + 1, Math.min(clip.channels[0].length, Math.round(value)));
  renderRange();
  say('');
}
startField.addEventListener('change', () => setPoint(startField, true));
endField.addEventListener('change', () => setPoint(endField, false));
startSlide.addEventListener('input', () => setPoint(startSlide, true));
endSlide.addEventListener('input', () => setPoint(endSlide, false));
button('whole').addEventListener('click', () => { if (clip) { stop(); start = 0; end = clip.channels[0].length; renderRange(); say('Entire clip selected.'); } });

play.addEventListener('click', async () => {
  if (!clip || source) return;
  const data = clip;
  const request = ++playVersion;
  play.disabled = true;
  stopButton.disabled = false;
  try {
    context ??= new AudioContext();
    await context.resume();
    if (request !== playVersion || clip !== data) return;
    if (!audio) {
      audio = context.createBuffer(data.channels.length, data.channels[0].length, data.rate);
      data.channels.forEach((samples, index) => audio!.getChannelData(index).set(samples));
    }
    const node = context.createBufferSource();
    node.buffer = audio;
    node.loop = true;
    node.loopStart = start / data.rate;
    node.loopEnd = end / data.rate;
    node.connect(context.destination);
    node.start(0, node.loopStart);
    source = node;
    say('Loop playing.');
  } catch {
    if (request === playVersion) { stop(); say('This browser could not start audio playback.'); }
  }
});
stopButton.addEventListener('click', () => { stop(); say('Playback stopped.'); play.focus(); });
button('export').addEventListener('click', () => {
  if (!clip) return;
  const data = writeWave(clip, start, end);
  const url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/\.wav$/i, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 70) || 'audio'}-loop.wav`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  say(`WAV export ready: ${end - start} frames.`);
});
