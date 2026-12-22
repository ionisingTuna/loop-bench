export type Clip = { rate: number; channels: Float32Array[] };
export const MAX_FILE_BYTES = 48 * 1024 * 1024;
const MAX_SAMPLES = 12_000_000;

function tag(view: DataView, at: number) {
  return String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
}

export function readWave(bytes: ArrayBuffer): Clip {
  const view = new DataView(bytes);
  if (bytes.byteLength < 12 || tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') {
    throw new Error('Choose a RIFF WAV file.');
  }
  const end = view.getUint32(4, true) + 8;
  if (end < 12 || end > bytes.byteLength) throw new Error('This WAV is truncated.');

  let format = -1, data = -1, size = 0;
  for (let at = 12; at + 8 <= end;) {
    const length = view.getUint32(at + 4, true);
    const next = at + 8 + length + (length % 2);
    if (next > end) throw new Error('This WAV has a truncated chunk.');
    const name = tag(view, at);
    if (name === 'fmt ' && format < 0) {
      if (length < 16) throw new Error('This WAV has an invalid format chunk.');
      format = at + 8;
    } else if (name === 'data' && data < 0) {
      data = at + 8;
      size = length;
    }
    at = next;
  }
  if (format < 0 || data < 0 || !size) throw new Error('This WAV has no playable audio.');

  const kind = view.getUint16(format, true);
  const count = view.getUint16(format + 2, true);
  const rate = view.getUint32(format + 4, true);
  const align = view.getUint16(format + 12, true);
  const bits = view.getUint16(format + 14, true);
  if (!((kind === 1 && [8, 16, 24, 32].includes(bits)) || (kind === 3 && bits === 32))) {
    throw new Error('Use a PCM WAV (8, 16, 24 or 32 bit), or a 32-bit float WAV.');
  }
  if (count < 1 || count > 2 || rate < 8000 || rate > 96000 || align !== count * bits / 8 || size % align) {
    throw new Error('Use a mono or stereo WAV at 8 to 96 kHz with complete sample frames.');
  }
  const frames = size / align;
  if (frames * count > MAX_SAMPLES) throw new Error('This WAV is too long for this editor. Try a shorter clip.');

  const channels = Array.from({ length: count }, () => new Float32Array(frames));
  let offset = data;
  for (let i = 0; i < frames; i++) {
    for (const channel of channels) {
      let value: number;
      if (kind === 3) value = view.getFloat32(offset, true);
      else if (bits === 8) value = (view.getUint8(offset) - 128) / 128;
      else if (bits === 16) value = view.getInt16(offset, true) / 32768;
      else if (bits === 24) value = (view.getUint16(offset, true) + view.getInt8(offset + 2) * 65536) / 8388608;
      else value = view.getInt32(offset, true) / 2147483648;
      channel[i] = Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0;
      offset += bits / 8;
    }
  }
  return { rate, channels };
}

export function writeWave(clip: Clip, start: number, end: number): ArrayBuffer {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > clip.channels[0].length) {
    throw new RangeError('Choose a non-empty range inside the clip.');
  }
  const { channels, rate } = clip;
  const align = channels.length * 2;
  const length = (end - start) * align;
  const view = new DataView(new ArrayBuffer(44 + length));
  const put = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); view.setUint32(4, 36 + length, true); put(8, 'WAVE');
  put(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * align, true);
  view.setUint16(32, align, true); view.setUint16(34, 16, true);
  put(36, 'data'); view.setUint32(40, length, true);
  let offset = 44;
  for (let frame = start; frame < end; frame++) {
    for (const channel of channels) {
      const x = Math.max(-1, Math.min(1, channel[frame]));
      view.setInt16(offset, Math.max(-32768, Math.min(32767, Math.round(x * 32768))), true);
      offset += 2;
    }
  }
  return view.buffer;
}

export function demoClip(): Clip {
  const rate = 44100;
  const channels = [new Float32Array(rate * 4), new Float32Array(rate * 4)];
  const notes = [110, 130.81, 164.81, 146.83, 110, 130.81, 196, 164.81];
  for (let i = 0; i < channels[0].length; i++) {
    const t = i / rate;
    const beat = Math.floor(t * 2);
    const phase = t - beat / 2;
    const attack = Math.min(1, phase * 220);
    const kick = Math.sin(2 * Math.PI * (45 * phase + 2 * (1 - Math.exp(-phase * 33)))) * Math.exp(-phase * 25) * attack * .36;
    const bass = Math.sin(2 * Math.PI * notes[beat] * phase) * Math.exp(-phase * 6) * attack * .27;
    const hatTime = (phase + .25) % .25;
    const hat = Math.sin(i * 28.419) * Math.sin(i * 14.9893) * Math.min(1, hatTime * 700) * Math.exp(-hatTime * 64) * .11;
    channels[0][i] = kick + bass + hat;
    channels[1][i] = kick + bass - hat * .82;
  }
  return { rate, channels };
}
