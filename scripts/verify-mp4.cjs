'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');

function parseArgs(argv) {
  const args = { input: null, copy: null, report: path.join(__dirname, '..', 'docs', 'video-validation.json') };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--input') args.input = argv[++i];
    else if (argv[i] === '--copy') args.copy = argv[++i];
    else if (argv[i] === '--report') args.report = argv[++i];
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else throw new Error(`Unknown option: ${argv[i]}`);
  }
  return args;
}

function ffmpegPath() {
  if (process.env.ORBIT_FFMPEG_EXE) return path.resolve(process.env.ORBIT_FFMPEG_EXE);
  const source = "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())";
  const command = process.platform === 'win32' ? 'py' : 'python3.12';
  const args = process.platform === 'win32' ? ['-3.12', '-c', source] : ['-c', source];
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function pythonVersions() {
  const source = "import imageio_ffmpeg,sys; print(sys.version.split()[0]); print(imageio_ffmpeg.__version__)";
  const command = process.platform === 'win32' ? 'py' : 'python3.12';
  const args = process.platform === 'win32' ? ['-3.12', '-c', source] : ['-c', source];
  const rows = execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split(/\r?\n/);
  return { python: rows[0], imageioFfmpeg: rows[1] };
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('error', reject);
    stream.once('end', () => resolve(hash.digest('hex')));
  });
}

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\nUse --help for usage.\n`); process.exitCode = 2; return; }
  if (args.help) {
    process.stdout.write('node scripts/verify-mp4.cjs --input <video.mp4> [--copy <copied-video.mp4>] [--report <json-report-path>]\nDecodes the full input with ffmpeg, verifies format/duration/frame count/audio absence and optional copy hash.\n');
    return;
  }
  if (!args.input) throw new Error('Pass --input with the rendered MP4.');
  const input = path.resolve(args.input);
  if (!fs.existsSync(input)) throw new Error(`Input video not found: ${path.basename(input)}`);
  const exe = ffmpegPath();
  const versions = pythonVersions();
  const versionLine = execFileSync(exe, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split(/\r?\n/)[0];

  const nullTarget = process.platform === 'win32' ? 'NUL' : '/dev/null';
  const argsList = [
    '-hide_banner', '-loglevel', 'info', '-nostats', '-threads', '2', '-filter_threads', '2',
    '-i', input, '-map', '0:v:0', '-an', '-progress', 'pipe:1', '-f', 'null', nullTarget
  ];
  const decoded = spawnSync(exe, argsList, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 10 * 60 * 1000, windowsHide: true });
  if (decoded.error) throw decoded.error;
  if (decoded.status !== 0) throw new Error(`ffmpeg decode pass failed (${decoded.status}): ${(decoded.stderr || '').slice(-1600)}`);
  const log = `${decoded.stdout || ''}\n${decoded.stderr || ''}`;
  const videoLine = log.split(/\r?\n/).find((line) => /Stream #\d+:\d+.*Video:/i.test(line)) || '';
  const durationMatch = log.match(/Duration:\s*(\d\d:\d\d:\d\d\.\d+)/i);
  const frameLines = [...(decoded.stdout || '').matchAll(/^frame=(\d+)/gm)];
  const frameCountDecoded = frameLines.length ? Number(frameLines[frameLines.length - 1][1]) : null;
  const hasAudioStream = /Stream #\d+:\d+.*Audio:/i.test(log);
  const report = {
    suite: 'orbit_film full MP4 decode validation',
    timestampUtc: new Date().toISOString(),
    inputFile: path.basename(input),
    copyFile: args.copy ? path.basename(path.resolve(args.copy)) : null,
    fileBytes: fs.statSync(input).size,
    ffmpeg: versionLine,
    python: versions.python,
    imageioFfmpeg: versions.imageioFfmpeg,
    videoStream: videoLine.trim(),
    duration: durationMatch ? durationMatch[1] : null,
    decodedFrames: frameCountDecoded,
    audioStreamPresent: hasAudioStream,
    decodeExitCode: decoded.status,
    decodeThreads: 2,
    result: 'PASS'
  };
  if (!/Video:\s*h264/i.test(videoLine) || !/yuv420p/i.test(videoLine) || !/1440x810/.test(videoLine) || !/24(?:\.0+)?\s*fps/.test(videoLine) || report.duration !== '00:00:18.00' || report.decodedFrames !== 432 || hasAudioStream) {
    throw new Error(`Video validation did not match the delivery target: ${JSON.stringify(report)}`);
  }
  report.sha256 = await hashFile(input);
  if (args.copy) {
    const copy = path.resolve(args.copy);
    if (!fs.existsSync(copy)) throw new Error(`Copy not found: ${path.basename(copy)}`);
    report.copySha256 = await hashFile(copy);
    report.copyMatches = report.sha256 === report.copySha256;
    if (!report.copyMatches) throw new Error('The output copy differs from the rendered MP4.');
  }
  const reportPath = path.resolve(args.report);
  if (process.env.ARC_VERIFY_READ_ONLY !== '1') fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  if (process.env.ARC_VERIFY_READ_ONLY !== '1') fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`Video validation failed: ${error.message}\n`);
  process.exitCode = 1;
});
