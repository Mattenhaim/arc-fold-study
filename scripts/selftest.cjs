'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const film = require('../app.js');
const inputPath = path.join(__dirname, '..', 'brief', 'creative-input.json');
const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));

const checks = [];
const check = (id, label, fn) => {
  fn();
  checks.push({ id, label, result: 'PASS' });
};

check('Q1', '18 seconds is exactly 432 frames at 24 fps', () => {
  assert.equal(film.fps, input.render.fps);
  assert.equal(film.totalFrames, input.render.frameCount);
  assert.equal(film.durationSeconds, film.totalFrames / film.fps);
});

check('Q2', 'five shot ranges cover all 432 frames once', () => {
  const shots = input.shots;
  assert.equal(shots[0].firstFrame, 0);
  assert.equal(shots[shots.length - 1].lastFrame, film.totalFrames - 1);
  for (let i = 1; i < shots.length; i += 1) assert.equal(shots[i].firstFrame, shots[i - 1].lastFrame + 1);
  assert.equal(shots.reduce((total, shot) => total + shot.lastFrame - shot.firstFrame + 1, 0), film.totalFrames);
});

check('Q3', 'folding envelope begins closed and settles open without angle jumps', () => {
  assert.equal(film.computePoseAtFrame(0).openness, 0);
  assert.equal(film.computePoseAtFrame(180).openness, 1);
  assert.equal(film.computePoseAtFrame(431).openness, 1);
  let prior = film.computePoseAtFrame(0);
  for (let frame = 1; frame < film.totalFrames; frame += 1) {
    const pose = film.computePoseAtFrame(frame);
    assert.ok(Math.abs(pose.arm1Angle - prior.arm1Angle) < 0.1, `arm1 jump at frame ${frame}`);
    assert.ok(Math.abs(pose.arm2Angle - prior.arm2Angle) < 0.1, `arm2 jump at frame ${frame}`);
    assert.ok(Math.abs(pose.headAngle - prior.headAngle) < 0.1, `head jump at frame ${frame}`);
    prior = pose;
  }
});

check('Q4', 'arm/head lengths, finite key points, and head-to-table clearance hold across every frame', () => {
  const expected = input.geometry.armLengthsPx.concat(input.geometry.headLengthPx);
  for (let frame = 0; frame < film.totalFrames; frame += 1) {
    const pose = film.computePoseAtFrame(frame);
    const lengths = [pose.arm1Length, pose.arm2Length, pose.headLength];
    lengths.forEach((length, i) => assert.ok(Math.abs(length - expected[i]) < 1e-9));
    for (const p of [pose.root, pose.elbow, pose.wrist, pose.nose]) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    }
    assert.ok(Number.isFinite(pose.headBottomY));
    assert.ok(pose.headBottomY <= pose.tableSurfaceY - 1, `lamp head crosses tabletop at frame ${frame}: ${pose.headBottomY}`);
  }
});

check('Q5', 'configuration is bounded and unknown palette has deterministic fallback', () => {
  for (const palette of ['outside', 'constructor', 'toString', '__proto__', 'valueOf', 'hasOwnProperty', '', null, ['blue'], {}]) {
    assert.equal(film.resolveConfig({ palette, brightness: -500 }).palette, 'silver');
  }
  for (const palette of ['silver', 'bronze', 'blue']) {
    assert.deepEqual(film.resolveConfig({ palette, brightness: '72' }), { palette, brightness: 72 });
  }
  assert.deepEqual(film.resolveConfig(null), { palette: 'silver', brightness: 72 });
  assert.equal(film.resolveConfig({ palette: 'blue', brightness: -500 }).brightness, 0);
  assert.equal(film.resolveConfig({ palette: 'silver', brightness: 0 }).brightness, 0);
  assert.equal(film.resolveConfig({ palette: 'bronze', brightness: 800 }).brightness, 100);
  assert.deepEqual(Object.keys(film.palettes).sort(), ['blue', 'bronze', 'silver']);
});

check('Q6', 'render dimensions and video format candidates meet brief', () => {
  assert.equal(film.width, input.render.logicalWidth);
  assert.equal(film.height, input.render.logicalHeight);
  assert.equal(typeof film.renderFrame, 'function');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.match(js, /ctx\.scale\(HERO_SCALE,\s*HERO_SCALE\)/);
  assert.doesNotMatch(js, /ctx\.scale\([^,()]+\)/);
  assert.match(js, /video\/webm;codecs=vp9/);
  assert.match(js, /video\/webm;codecs=vp8/);
  assert.match(js, /video\/mp4;codecs=avc1\.42E01E/);
  assert.match(js, /captureStream\(0\)/);
  assert.match(html, /aria-label="弧光 02 阅读灯/);
  assert.match(html, /id="brightness" type="range" min="0" max="100"/);
  assert.doesNotMatch(js, /AudioContext|createMediaElementSource|new Audio\s*\(/);
  assert.doesNotMatch(`${html}\n${js}\n${css}`, /https?:\/\//i);
  assert.doesNotMatch(css, /@import|url\(\s*["']?https?:/i);
  assert.doesNotMatch(html, /<audio\b|<video\b/i);
});

check('Q7', 'every enabled light cone preserves left-to-left and right-to-right world-X ordering; zero brightness disables it', () => {
  assert.equal(typeof film.computeBeamProjection, 'function');
  for (let frame = 176; frame < film.totalFrames; frame += 1) {
    const projection = film.computeBeamProjection(frame, 72, 1);
    assert.equal(projection.enabled, true);
    assert.ok(projection.normal.y > 0.02, `lamp normal does not reach the desk at frame ${frame}`);
    assert.ok(projection.lampLeft.x < projection.lampRight.x, `emitter endpoints crossed at frame ${frame}`);
    assert.ok(projection.poolLeft < projection.poolRight, `pool endpoints crossed at frame ${frame}`);
    assert.ok(Math.abs(projection.target.x - projection.rayTarget.x) < 1e-8, `projection was clamped off axis at frame ${frame}`);
    assert.ok(projection.span * 2 > projection.lampRight.x - projection.lampLeft.x, `beam does not widen at frame ${frame}`);
  }
  assert.equal(film.computeBeamProjection(252, 0, 1).enabled, false);
});

const report = {
  suite: 'orbit_film Node standard-library self-test',
  timestampUtc: new Date().toISOString(),
  runtime: process.version,
  result: 'PASS',
  checksPassed: checks.length,
  checksFailed: 0,
  scope: 'timeline, deterministic geometry, configuration bounds, source contract; no browser pixels/codecs tested',
  derivedValues: {
    fps: film.fps,
    frameCount: film.totalFrames,
    durationSeconds: film.totalFrames / film.fps,
    shotFrameCounts: input.shots.map((shot) => shot.lastFrame - shot.firstFrame + 1),
    maxObservedOneFrameJointDeltaRadians: maxAngularDelta(film),
    minimumLampHeadClearancePx: minimumHeadClearance(film),
    palettes: Object.keys(film.palettes)
  },
  checks
};

function maxAngularDelta(api) {
  let max = 0;
  for (let i = 1; i < api.totalFrames; i += 1) {
    const a = api.computePoseAtFrame(i - 1);
    const b = api.computePoseAtFrame(i);
    max = Math.max(max, Math.abs(a.arm1Angle - b.arm1Angle), Math.abs(a.arm2Angle - b.arm2Angle), Math.abs(a.headAngle - b.headAngle));
  }
  return Number(max.toFixed(9));
}

function minimumHeadClearance(api) {
  let clearance = Infinity;
  for (let i = 0; i < api.totalFrames; i += 1) {
    const pose = api.computePoseAtFrame(i);
    clearance = Math.min(clearance, pose.tableSurfaceY - pose.headBottomY);
  }
  return Number(clearance.toFixed(6));
}

const outPath = path.join(__dirname, '..', 'evidence', 'selftest-result.json');
if (process.env.ARC_VERIFY_READ_ONLY !== '1') fs.mkdirSync(path.dirname(outPath), { recursive: true });
if (process.env.ARC_VERIFY_READ_ONLY !== '1') fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
