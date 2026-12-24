# Nightingale — Home Karaoke Stage & Pitch Studio

Nightingale is a local-first home karaoke stage inspired by the open-source Nightingale karaoke project. Sing along immediately with synchronized `.lrc` lyrics, a live pitch contour guide, real microphone autocorrelation pitch scoring (or mic-free vocal practice mode), key transposition (`-6` to `+6` semitones), tempo scaling (`80%` to `120%`), a party queue, a local `S / A / B / C` leaderboard, and an optional on-demand **AI Karaoke Songwriter & Vocal Coach** powered by Nimi Runtime.

## First Steps

1. **Take the stage immediately with zero sign-in** — Nightingale opens directly onto the neon karaoke stage preloaded with 4 curated backing tracks (*Neon Midnight Skyline*, *Starlight Coffeehouse*, *Tokyo Raindrop Groove*, and *Velvet Encore Anthem*). Press **Play** (or the `Space` key) to start the Web Audio instrumental arrangement, watch the synchronized lyric teleprompter sweep in real time, and toggle **Vocal Guide** on or off as you learn each melody.
2. **Sing with your microphone or practice mic-free** — Enable **Live Mic** to run real-time autocorrelation pitch detection against the target melody contour ribbon, or stay in **Practice Mode** to rehearse timing, key shifts, and pitch accuracy without connecting a microphone. Hit consecutive lines on pitch to build your combo multiplier (`1x`–`4x`) and earn an end-of-song Vocal Score (`S`, `A`, `B`, or `C`) saved to the local leaderboard.
3. **Transpose key, scale tempo, and run a party queue** — Shift any song from `-6` to `+6` semitones to match your vocal range, adjust tempo from `80%` to `120%`, queue up tracks for friends in the **Party Queue** tab, and edit or retime `.lrc` timestamps in the built-in LRC Editor.
4. **Bring your own tracks and `.lrc` lyrics** — Drag and drop local `.mp3`, `.wav`, or `.ogg` audio files together with `.lrc` timestamped lyrics onto the songbook panel, or export and import your custom songs, queue, and `.lrc` charts as standard `.lrc` or JSON songbook backups at any time.

## On-Demand AI Karaoke Songwriter & Vocal Coach (Nimi Runtime)

Click **AI Vocal Coach** in the top toolbar whenever you want to write a custom karaoke song, duet arrangement, or vocal warm-up chart through your connected Nimi Runtime:

- **Structured `.lrc` & Melody Composition** — Describe a song theme, BPM, key, or vocal range goal (or click **Load Sample Prompt** for an upbeat 112 BPM synth-pop duet in G Major) to generate timestamped `.lrc` lyrics with target melody MIDI notes, Singer `A` / `B` / `All` part assignments, and vocal breath tips via the `vocal_coach` text model slot.
- **One-Click Stage & Queue Loading** — Preview the generated title, key, tempo, duet lines, and breath tips, then click **Add Song to Stage & Queue** to insert the playable track into your songbook, add it to the queue, and load it immediately onto the teleprompter.
- **Model Selection Inside the Drawer** — Configure or switch models for `vocal_coach` directly inside the AI Vocal Coach drawer. If Nimi is disconnected or unconfigured, clicking **Generate Song** opens Nimi Center for setup while keeping all your local songs, queue, custom `.lrc` edits, and leaderboard scores intact.

## Cross-App Songbook Integration

When connected to Nimi Runtime, Nightingale passively exposes the local integration `io.github.nimiplatform.nightingale.songbook.v1` with two operations:

- `songbook.list` — Lists songs currently stored in your Nightingale songbook with optional source (`builtin`, `local`, `ai`), search query, and limit filters, alongside the active song ID and queue length.
- `songbook.add_song` — Validates and adds a playable karaoke song (title, artist, BPM, key, vocal tips, and structured `lrcLines` or standard `.lrc` text) directly into your local Nightingale songbook and optionally loads or queues it on stage.

## Data Storage & Privacy

- All songs, custom `.lrc` edits, party queue entries, stage preferences, and leaderboard scores are stored locally in your browser (`localStorage`) or exported on demand as `.lrc` / `.json` files. Local audio files you drop onto the stage stay inside your current browser session and are never uploaded.
- Microphone audio is analyzed strictly in-memory via the browser Web Audio API for pitch estimation and is never recorded or transmitted.
- Nightingale makes zero direct external network requests and collects zero telemetry.
- When you invoke the optional AI Vocal Coach, only your song theme or vocal goal and active track context are sent to your configured Nimi Runtime model slot (`vocal_coach`).

## Limitations

- Built-in tracks use a lightweight Web Audio instrumental and vocal-guide synthesizer rather than bundled multi-gigabyte stem-separation models; bring local `.mp3`/`.wav`/`.ogg` instrumentals and `.lrc` files for commercial recordings.
- Local audio files loaded via file picker or drag-and-drop exist as session object URLs and must be re-selected after reloading the page, while their `.lrc` lyrics and scores persist in `localStorage`.
- Live microphone pitch detection requires browser/host microphone permission; Practice Mode remains fully usable without a microphone.

## Help & Upstream Project

- [Nimi fork](https://github.com/nimiplatform/nightingale) · [Report an issue](https://github.com/nimiplatform/nimi/issues)
- Upstream Nightingale project (GPL-3.0-or-later License): https://github.com/rzru/nightingale
- Upstream Nightingale documentation & releases: https://github.com/rzru/nightingale/releases
