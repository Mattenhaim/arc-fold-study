'use strict';

// Evaluate the immutable release, including an optional full container decode.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const video = 'arc-02-silent-18s.mp4';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const inventory = fs.readFileSync(path.join(root, 'INVENTORY.md'), 'utf8');
const hashes = new Map();
const entries = inventory.split(/\r?\n/).filter(row => row.startsWith('| ' + String.fromCharCode(96)));
for (const row of entries) {
  const [,filename,byteLength,hash] = row.split('|').map(x => x.trim().replace(/\x60/g, ''));
  const target = path.resolve(root, filename);
  assert.ok(target.startsWith(root + path.sep) && !hashes.has(filename), 'unsafe or duplicated inventory path');
  assert.ok(fs.lstatSync(target).isFile(), 'expected regular file ' + filename);
  const data = fs.readFileSync(target);
  assert.equal(data.length, Number(byteLength), filename + ' size');
  assert.equal(digest(data), hash, filename + ' digest');
  hashes.set(filename, hash);
}
for (const name of ['README.md','index.html','styles.css','app.js','webm.js','brief/creative-input.json','brief/原始委托.md','docs/RUBRIC.md','docs/来源与授权.md',video,'scripts/acceptance.cjs','scripts/playback.cjs','scripts/verify-mp4.cjs','scripts/selftest.cjs','docs/README.md','docs/video-validation.json','evidence/selftest-result.json']) assert.ok(hashes.has(name), 'missing ' + name);
console.log(process.platform, os.release(), process.arch, 'Node', process.version);
console.log('PASS inventory:', hashes.size, 'files checked by size and SHA-256');
const run = (script, args=[]) => JSON.parse(execFileSync(process.execPath, [path.join(__dirname, script), ...args], {
  cwd: root, encoding: 'utf8', env: { ...process.env, ARC_VERIFY_READ_ONLY: '1' }, timeout: 120000
}));
const playback = run('playback.cjs');
assert.equal(playback.result,'PASS');
assert.ok(playback.checks >= 60);
console.log('PASS playback:', playback.checks, 'transport checks on a controlled clock');
const live = run('selftest.cjs');
const saved = JSON.parse(fs.readFileSync(path.join(root,'evidence/selftest-result.json'),'utf8'));
const d = live.derivedValues;
assert.equal(live.result,'PASS');
assert.equal(live.checksFailed,0);
assert.equal(live.checksPassed,7);
assert.deepEqual(d.shotFrameCounts,[72,84,96,98,82]);
assert.deepEqual(d.shotFrameCounts,saved.derivedValues.shotFrameCounts);
assert.equal(d.frameCount,432);
assert.equal(d.fps,24);
assert.ok(d.minimumLampHeadClearancePx>=1);
console.log('PASS geometry:', live.checksPassed, 'checks, shots', d.shotFrameCounts.join('+'), '=', d.frameCount);
console.log('Clearance (px):', d.minimumLampHeadClearancePx, 'Max joint step (rad):', d.maxObservedOneFrameJointDeltaRadians);
console.log('MP4 SHA-256:',hashes.get(video));
if (process.argv.includes('--video')) {
  const v = run('verify-mp4.cjs',['--input',video]);
  assert.equal(v.result,'PASS');
  assert.equal(v.decodedFrames,432);
  assert.equal(v.duration,'00:00:18.00');
  assert.equal(v.audioStreamPresent,false);
  assert.equal(v.sha256,hashes.get(video));
  assert.match(v.videoStream,/h264/i);
  assert.match(v.videoStream,/1440x810/);
  assert.match(v.videoStream,/24(?:\.0+)? fps/);
  console.log('Python',v.python,'imageio-ffmpeg',v.imageioFfmpeg);
  console.log(v.ffmpeg.split(' Copyright')[0]);
  console.log('PASS decode:',v.decodedFrames,'frames,',v.duration,'H.264 1440x810 24 fps, audio:',v.audioStreamPresent,'exit:',v.decodeExitCode);
} else console.log('Decode skipped. Add --video for a full FFmpeg run.');
