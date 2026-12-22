import { expect, test } from '@playwright/test';
import { readWave, writeWave } from './wave';
import { readFile } from 'node:fs/promises';

test('stereo slice exports selected frames without reordering channels', () => {
  const clip = { rate: 22050, channels: [Float32Array.of(0, -.5, .5, -.25), Float32Array.of(0, .25, -.25, .125)] };
  const output = writeWave(clip, 1, 3);
  expect([...new Int16Array(output, 44)]).toEqual([-16384, 8192, 16384, -8192]);
  const decoded = readWave(output);
  expect(decoded.rate).toBe(22050);
  expect(decoded.channels.map(x => [...x])).toEqual([[-.5, .5], [.25, -.25]]);
  expect(() => writeWave(clip, 3, 3)).toThrow(RangeError);
  expect(() => readWave(output.slice(0, 45))).toThrow('truncated');
});

test('loads a demo, plays a range and downloads matching WAV frames', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load synth demo' }).click();
  await page.getByRole('heading', { name: 'Bench Groove' }).waitFor();
  const start = page.getByRole('spinbutton', { name: 'Start frame' });
  const end = page.getByRole('spinbutton', { name: 'End frame (exclusive)' });
  await start.fill('44100'); await start.press('Tab');
  await end.fill('88200'); await end.press('Tab');
  await expect(page.locator('#length')).toContainText('1.0000 s');
  await page.getByRole('button', { name: 'Play loop' }).click();
  await expect(page.getByRole('status')).toHaveText('Loop playing.');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Playback stopped.');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export WAV' }).click()]);
  const bytes = await readFile((await download.path())!);
  const decoded = readWave(Uint8Array.from(bytes).buffer);
  expect(decoded.rate).toBe(44100);
  expect(decoded.channels.map(x => x.length)).toEqual([44100, 44100]);
});

test('file input imports valid PCM and rejects a non-WAV without dropping the open clip', async ({ page }) => {
  await page.goto('/');
  const input = page.getByLabel('Choose a WAV file');
  await input.setInputFiles({ name: 'quiet.wav', mimeType: 'audio/wav', buffer: Buffer.from(writeWave({ rate: 16000, channels: [new Float32Array(800)] }, 0, 800)) });
  await expect(page.getByRole('heading', { name: 'quiet.wav' })).toBeVisible();
  await input.setInputFiles({ name: 'wrong.wav', mimeType: 'audio/wav', buffer: Buffer.from('this is not an audio file') });
  await expect(page.getByRole('status')).toHaveText('Choose a RIFF WAV file.');
  await expect(page.getByRole('heading', { name: 'quiet.wav' })).toBeVisible();
});
