'use strict';

/* Small keyframe QA render; only contact sheet and one full-resolution PNG are written. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const film = require('../app.js');

function parseArgs(argv) {
  const result = { outputDir: null, modulePath: process.env.ORBIT_CANVAS_MODULE || '' };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (key === '--output-dir') result.outputDir = argv[++i];
    else if (key === '--canvas-module') result.modulePath = argv[++i];
    else if (key === '--help' || key === '-h') result.help = true;
    else throw new Error(`Unknown option: ${key}`);
  }
  return result;
}
function hash(data) { return crypto.createHash('sha256').update(data).digest('hex'); }
function pixels(ctx) {
  const p = ctx.getImageData(0, 0, film.width, film.height).data;
  return Buffer.from(p.buffer, p.byteOffset, p.byteLength);
}
function savePng(canvas, target) { fs.writeFileSync(target, canvas.toBuffer('image/png')); }

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write('node scripts/inspect-frames.cjs --output-dir <work/orbit_checks> [--canvas-module <module-path>]\nWrites one labeled six-frame contact sheet and one 1440x810 frame.\n');
    return;
  }
  if (!args.outputDir) throw new Error('Pass --output-dir for the separately stored QA images.');
  if (!args.modulePath) throw new Error('Pass --canvas-module or set ORBIT_CANVAS_MODULE to the installed @napi-rs/canvas module.');
  const canvasApi = require(path.resolve(args.modulePath));
  if (typeof canvasApi.createCanvas !== 'function') throw new Error('The selected module does not export createCanvas().');
  const moduleMetaPath = path.join(path.resolve(args.modulePath), 'package.json');
  const moduleMeta = JSON.parse(fs.readFileSync(moduleMetaPath, 'utf8'));
  const outDir = path.resolve(args.outputDir);
  fs.mkdirSync(outDir, { recursive: true });
  const config = film.resolveConfig({ palette: 'silver', brightness: 72 });
  const sheet = canvasApi.createCanvas(1120, 930);
  const sheetCtx = sheet.getContext('2d');
  sheetCtx.fillStyle = '#101719'; sheetCtx.fillRect(0, 0, 1120, 930);
  const frameNos = [0, 72, 156, 252, 350, 431];
  const shotNames = ['01  FOLD / 收纳', '02  UNFOLD / 展开', '03  AIM / 调角', '04  READ / 阅读', '05  SIGNATURE / 落版', 'END / FINAL FRAME'];
  const snapshots = [];

  for (let i = 0; i < frameNos.length; i += 1) {
    const frame = frameNos[i];
    // Each sample keeps an independent native surface; subsequent frames cannot mutate earlier samples.
    const frameCanvas = canvasApi.createCanvas(film.width, film.height);
    const frameCtx = frameCanvas.getContext('2d');
    film.renderFrame(frameCtx, frame, config);
    if (frame === 252) savePng(frameCanvas, path.join(outDir, 'arc-02-frame-252-1440x810.png'));
    snapshots.push(frameCanvas);
  }
  for (let i = 0; i < frameNos.length; i += 1) {
    const frame = frameNos[i];
    const col = i % 2, row = Math.floor(i / 2);
    const left = 34 + col * 550, top = 24 + row * 300;
    sheetCtx.fillStyle = '#d2bd96'; sheetCtx.font = '600 15px "Segoe UI", "Microsoft YaHei", sans-serif';
    sheetCtx.textAlign = 'left'; sheetCtx.fillText(`${shotNames[i]}     /     FRAME ${String(frame).padStart(3, '0')}`, left, top + 17);
    sheetCtx.strokeStyle = 'rgba(222,228,218,0.18)'; sheetCtx.lineWidth = 1;
    sheetCtx.strokeRect(left - 1, top + 27, 522, 294);
    sheetCtx.drawImage(snapshots[i], left, top + 28, 520, 292.5);
  }
  savePng(sheet, path.join(outDir, 'arc-02-contact-sheet-6.png'));

  const checkCanvas = canvasApi.createCanvas(film.width, film.height);
  const checkCtx = checkCanvas.getContext('2d');
  film.renderFrame(checkCtx, 216, config);
  const repeatedA = pixels(checkCtx);
  film.renderFrame(checkCtx, 216, config);
  const repeatedB = pixels(checkCtx);
  film.renderFrame(checkCtx, 217, config);
  const adjacent = pixels(checkCtx);
  film.renderFrame(checkCtx, 0, config);
  const start = pixels(checkCtx);
  film.renderFrame(checkCtx, 252, { ...config, brightness: 0 });
  const zeroBrightness = pixels(checkCtx);
  film.renderFrame(checkCtx, 252, config);
  const normalBrightness = pixels(checkCtx);
  const report = {
    suite: 'orbit_film native Canvas keyframe inspection',
    timestampUtc: new Date().toISOString(),
    renderer: `${moduleMeta.name}@${moduleMeta.version}`,
    rendererLicense: moduleMeta.license,
    canvas: `${film.width}x${film.height}`,
    contactSheetCache: 'independent native canvas surface retained for each sampled frame',
    frames: frameNos,
    deterministicSameFrame216: repeatedA.equals(repeatedB),
    frame216Sha256: hash(repeatedA),
    adjacentFrame216And217Differ: !repeatedA.equals(adjacent),
    startAndMiddleDiffer: !start.equals(repeatedA),
    brightnessZeroDisablesBeam: !film.computeBeamProjection(252, 0, 1).enabled,
    brightnessZeroKeepsFrameRenderable: !zeroBrightness.equals(normalBrightness),
    files: [
      'arc-02-contact-sheet-6.png',
      'arc-02-frame-252-1440x810.png'
    ],
    inspected: 'contact sheet and full-resolution export are for visual QA; no image sequence or full video emitted'
  };
  if (!report.deterministicSameFrame216 || !report.adjacentFrame216And217Differ || !report.startAndMiddleDiffer || !report.brightnessZeroDisablesBeam || !report.brightnessZeroKeepsFrameRenderable) {
    throw new Error(`Unexpected native render invariants: ${JSON.stringify(report)}`);
  }
  fs.writeFileSync(path.join(outDir, 'native-render-check.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

try { main(); }
catch (error) { process.stderr.write(`Inspection render failed: ${error.message}\n`); process.exitCode = 1; }
