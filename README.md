# Loop Bench

https://github.com/user-attachments/assets/f9f01e6f-c779-4cc3-b639-5f34483ad27a

[Watch the 8 second promo](promo/promo.mp4)


A small WAV editor that runs in the browser. Load a local clip, set two points on its waveform, listen to the loop, and export just that slice. There's no server for audio and no upload. The built-in Bench Groove is generated on the device, with no sampled audio.
![The waveform shows the second second of the built-in groove selected.](demo.png)

```sh
npm ci
npm run dev
```

Use Node 20.19+ (20.x) or 22.12+. Choose **Load synth demo** to start with a four-second stereo clip. Move the two sliders, or enter exact sample-frame numbers. For example, frames **44,100 to 88,200** select the second second of the demo. Click **Play loop** to preview, **Stop** to edit in silence, or **Export WAV** to download. Adjusting the range stops playback so the preview never keeps playing an old selection.

## Format and decisions

- Imports ordinary mono/stereo RIFF WAV: integer PCM 8/16/24/32-bit or IEEE float 32-bit, 8 to 96 kHz. WAVE_FORMAT_EXTENSIBLE, compressed WAV and RF64 aren't supported. Input is limited to 48 MiB and 12 million sample values.
- Parses source frames directly instead of loading through a decoder that can resample to the audio context rate. Web Audio handles preview; export uses the original sample rate and channel count. The selection includes the start frame and excludes the end frame.
- Exports 16-bit interleaved PCM WAV and discards source metadata. This is a hard cut, with no crossfade or normalization. Listen for clicks at the seam and move a point if needed.
- Uses original sample peaks for display. It doesn't send playback, file contents, or filenames over the network.

```sh
npx playwright install chromium
npm test
npm run build
```

The tests cover decoding PCM, selection bounds, sample-exact stereo export, invalid input, browser playback controls, and reading the exported file back.

## Architecture

```mermaid
flowchart TD
    A["Local WAV or built-in demo"] --> B["wave.ts: read or generate sample frames"]
    B --> C["app.ts: draw waveform and select a frame range"]
    C --> D["Browser Web Audio: preview and loop"]
    C --> E["wave.ts: encode selected frames"]
    E --> F["Download a PCM WAV"]
```

## Local setup

```mermaid
flowchart TD
    A["Node 20.19+ or 22.12+"] --> B["npm ci"]
    B --> C["npm run dev: local Vite app"]
    B --> D["npm run build: type check and bundle"]
    B --> E["Install Playwright Chromium, then npm test"]
```
