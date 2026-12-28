'use strict';

/* Optional native/offline renderer. Browser-only page has no dependency on this file. */
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const film = require('../app.js');

function parseArgs(argv) {
  const result = { output: null, modulePath: process.env.ORBIT_CANVAS_MODULE || '', ffmpeg: process.env.ORBIT_FFMPEG_EXE || '', palette: 'silver', brightness: 72 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--output') result.output = argv[++i];
    else if (key === '--canvas-module') result.modulePath = argv[++i];
    else if (key === '--ffmpeg') result.ffmpeg = argv[++i];
    else if (key === '--palette') result.palette = argv[++i];
    else if (key === '--brightness') result.brightness = Number(argv[++i]);
    else if (key === '--help' || key === '-h') result.help = true;
    else throw new Error(`Unknown option: ${key}`);
  }
  return result;
}

function pythonFfmpegPath() {
  const source = "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())";
  const command = process.platform === 'win32' ? 'py' : 'python3.12';
  const args = process.platform === 'win32' ? ['-3.12', '-c', source] : ['-c', source];
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function help() {
  process.stdout.write([
    'Offline deterministic frame renderer → silent H.264 MP4',
    '',
    'node scripts/render-mp4.cjs --output <new-output.mp4> [--canvas-module <module-path>] [--ffmpeg <ffmpeg-path>] [--palette silver|bronze|blue] [--brightness 0..100]',
    '',
    'ORBIT_CANVAS_MODULE and ORBIT_FFMPEG_EXE may be used instead of the matching path flags.',
    'If no ffmpeg path is supplied, the script asks Python 3.12 imageio_ffmpeg.get_ffmpeg_exe().',
    'No frame sequence is written; raw RGBA frames stream from Node directly into ffmpeg.'
  ].join('\n') + '\n');
}

function writeFrame(stream, data) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error); else resolve();
    };
    stream.write(data, done);
  });
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\nUse --help for usage.\n`); process.exitCode = 2; return; }
  if (args.help) { help(); return; }
  if (!args.output) throw new Error('Pass --output with a new MP4 target path.');
  if (!args.modulePath) throw new Error('Pass --canvas-module or set ORBIT_CANVAS_MODULE to the installed @napi-rs/canvas module.');

  const modulePath = path.resolve(args.modulePath);
  const canvasApi = require(modulePath);
  if (typeof canvasApi.createCanvas !== 'function') throw new Error('The selected module does not export createCanvas().');
  const ffmpegPath = args.ffmpeg ? path.resolve(args.ffmpeg) : pythonFfmpegPath();
  if (!fs.existsSync(ffmpegPath)) throw new Error('The ffmpeg executable path does not exist; pass --ffmpeg or check Python 3.12 imageio_ffmpeg.');

  const config = film.resolveConfig({ palette: args.palette, brightness: args.brightness });
  const output = path.resolve(args.output);
  if (fs.existsSync(output)) throw new Error(`Refusing to overwrite existing output: ${output}`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const canvas = canvasApi.createCanvas(film.width, film.height);
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.getImageData !== 'function') throw new Error('Native Canvas 2D context with getImageData() was not available.');

  const ffArgs = [
    '-hide_banner', '-loglevel', 'warning', '-y',
    '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${film.width}x${film.height}`,
    '-framerate', String(film.fps), '-i', 'pipe:0', '-an',
    '-c:v', 'libx264', '-threads', '2', '-profile:v', 'high', '-level:v', '4.0', '-preset', 'medium', '-crf', '18',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output
  ];
  const encoder = spawn(ffmpegPath, ffArgs, { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  let encoderError;
  encoder.once('error', (error) => { encoderError = error; });
  let frameBytes = 0;
  try {
    for (let frame = 0; frame < film.totalFrames; frame += 1) {
      film.renderFrame(ctx, frame, config);
      const pixels = ctx.getImageData(0, 0, film.width, film.height).data;
      const chunk = Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength);
      frameBytes += chunk.byteLength;
      await writeFrame(encoder.stdin, chunk);
      if ((frame + 1) % 24 === 0) process.stderr.write(`\rRendered ${String(frame + 1).padStart(3, ' ')}/${film.totalFrames} frames`);
    }
    process.stderr.write('\n');
    encoder.stdin.end();
  } catch (error) {
    encoder.stdin.destroy();
    encoder.kill();
    try { fs.rmSync(output, { force: true }); } catch {}
    throw encoderError || error;
  }
  const exitCode = await new Promise((resolve) => encoder.once('close', resolve));
  if (exitCode !== 0) {
    try { fs.rmSync(output, { force: true }); } catch {}
    throw encoderError || new Error(`ffmpeg exited with code ${exitCode}`);
  }
  process.stdout.write(`${JSON.stringify({ output, width: film.width, height: film.height, fps: film.fps, frames: film.totalFrames, seconds: film.durationSeconds, codec: 'H.264 / libx264', threads: 2, pixelFormat: 'yuv420p', faststart: true, audioTracks: 0, streamedRgbaBytes: frameBytes, palette: config.palette, brightness: config.brightness }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`Export failed: ${error.message}\n`);
  process.exitCode = 1;
});
