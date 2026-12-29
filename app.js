/* Arc Light 02 — deterministic, dependency-free Canvas2D film. */
(() => {
  'use strict';

  const WIDTH = 1440;
  const HEIGHT = 810;
  const FPS = 24;
  const TOTAL_FRAMES = 432;
  const DURATION_SECONDS = 18;
  const TAU = Math.PI * 2;
  const TABLE_SURFACE_Y = 568;
  const HERO_SCALE = 1.18;
  const HERO_SHIFT_Y = -22;
  const HERO_PIVOT = { x: 760, y: 460 };
  const PALETTES = Object.freeze({
    silver: { label: '雾银 / MIST', dark: '#333d41', mid: '#89979a', bright: '#d7dfdc', edge: '#f2f1e7', accent: '#c2a678', glow: '#f3d6a0' },
    bronze: { label: '浅铜 / DUNE', dark: '#493b32', mid: '#aa8b69', bright: '#dec7a1', edge: '#f4e4c5', accent: '#d0a870', glow: '#ffdca4' },
    blue: { label: '青曜 / TIDAL', dark: '#293c42', mid: '#63838a', bright: '#b8cfcd', edge: '#e5f3eb', accent: '#89bbc0', glow: '#c9e5da' }
  });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const point = (x, y) => ({ x, y });
  const unit = (angle) => ({ x: Math.cos(angle), y: Math.sin(angle) });
  const addScaled = (p, v, n) => point(p.x + v.x * n, p.y + v.y * n);
  const heroPoint = (p) => point(
    HERO_PIVOT.x + (p.x - HERO_PIVOT.x) * HERO_SCALE,
    HERO_PIVOT.y + (p.y - HERO_PIVOT.y) * HERO_SCALE + HERO_SHIFT_Y
  );
  const projectedHeadBottom = (wrist, angle) => {
    const transformed = heroPoint(wrist);
    const s = Math.sin(angle), c = Math.cos(angle);
    let bottom = -Infinity;
    for (const x of [-17, 132]) for (const y of [-31, 24]) {
      bottom = Math.max(bottom, transformed.y + HERO_SCALE * (s * x + c * y));
    }
    return bottom;
  };
  const resolveConfig = (config = {}) => {
    const { palette, brightness } = config || {};
    const known = typeof palette === 'string' && Object.prototype.hasOwnProperty.call(PALETTES, palette);
    const level = typeof brightness === 'number' || typeof brightness === 'string' ? Number(brightness) : NaN;
    return {
      palette: known ? palette : 'silver',
      brightness: clamp(Number.isFinite(level) ? level : 72, 0, 100)
    };
  };

  /* Pure geometry: same input always returns the same articulated pose. */
  function computePoseAtFrame(frame) {
    const f = clamp(Math.round(Number(frame) || 0), 0, TOTAL_FRAMES - 1);
    const open = smooth(26, 154, f);
    const settle = smooth(144, 224, f);
    const root = point(705, 575);
    const arm1Angle = mix(-1.05, -1.53, open) + 0.035 * Math.sin(settle * Math.PI);
    const elbow = addScaled(root, unit(arm1Angle), 204);
    const arm2Angle = mix(2.90, TAU - 0.43, open) + 0.06 * Math.sin(settle * Math.PI);
    const wrist = addScaled(elbow, unit(arm2Angle), 164);
    const headTurn = smooth(156, 228, f);
    let headAngle = mix(-1.34, -0.36, open) - 0.05 * headTurn;
    const minimumHeadClearance = TABLE_SURFACE_Y - 1;
    if (projectedHeadBottom(wrist, headAngle) > minimumHeadClearance) {
      let safeAngle = -Math.PI / 2;
      let unsafeAngle = headAngle;
      if (projectedHeadBottom(wrist, safeAngle) <= minimumHeadClearance) {
        for (let iteration = 0; iteration < 28; iteration += 1) {
          const candidate = (safeAngle + unsafeAngle) / 2;
          if (projectedHeadBottom(wrist, candidate) <= minimumHeadClearance) safeAngle = candidate;
          else unsafeAngle = candidate;
        }
        headAngle = safeAngle;
      }
    }
    const nose = addScaled(wrist, unit(headAngle), 130);
    return {
      frame: f,
      openness: open,
      root,
      elbow,
      wrist,
      nose,
      arm1Angle,
      arm2Angle,
      headAngle,
      arm1Length: Math.hypot(elbow.x - root.x, elbow.y - root.y),
      arm2Length: Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y),
      headLength: Math.hypot(nose.x - wrist.x, nose.y - wrist.y),
      headBottomY: projectedHeadBottom(wrist, headAngle),
      tableSurfaceY: TABLE_SURFACE_Y
    };
  }

  function drawBackground(ctx, frame) {
    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, '#0c1114');
    bg.addColorStop(0.67, '#182125');
    bg.addColorStop(1, '#11191c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const halo = ctx.createRadialGradient(780, 365, 35, 780, 390, 650);
    halo.addColorStop(0, 'rgba(120,139,139,0.16)');
    halo.addColorStop(0.45, 'rgba(61,79,80,0.09)');
    halo.addColorStop(1, 'rgba(9,14,16,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#859293';
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i += 1) {
      ctx.beginPath();
      ctx.ellipse(760, 355, 310 + i * 56, 170 + i * 24, -0.1, Math.PI * 1.04, Math.PI * 1.96);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.045;
    for (let x = 76; x < WIDTH; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, HEIGHT); ctx.stroke();
    }
    for (let y = 42; y < HEIGHT; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WIDTH, y); ctx.stroke();
    }
    ctx.restore();

    const table = ctx.createLinearGradient(0, 550, 0, HEIGHT);
    table.addColorStop(0, '#283235');
    table.addColorStop(0.05, '#202a2d');
    table.addColorStop(1, '#101719');
    ctx.fillStyle = table;
    ctx.fillRect(0, 568, WIDTH, HEIGHT - 568);
    ctx.strokeStyle = 'rgba(218,226,218,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 568.5); ctx.lineTo(WIDTH, 568.5); ctx.stroke();

    // Fine, fixed hatch marks add a restrained brushed-paper grain without randomness.
    ctx.save();
    ctx.globalAlpha = 0.035;
    ctx.strokeStyle = '#d9dfd8';
    for (let i = 0; i < 92; i += 1) {
      const x = (i * 157 + 41) % WIDTH;
      const y = (i * 83) % HEIGHT;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 9, y + 2); ctx.stroke();
    }
    ctx.restore();

    const vignette = ctx.createRadialGradient(WIDTH * 0.51, HEIGHT * 0.46, 260, WIDTH * 0.51, HEIGHT * 0.46, 900);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.53)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  function computeBeamProjection(poseOrFrame, brightness = 72, reveal = 1) {
    const pose = typeof poseOrFrame === 'number' ? computePoseAtFrame(poseOrFrame) : poseOrFrame;
    const direction = unit(pose.headAngle);
    const normal = { x: -direction.y, y: direction.x };
    const source = addScaled(addScaled(pose.wrist, direction, 66), normal, 18);
    const rayDistance = normal.y > 0.02 ? Math.max(0, (592 - source.y) / normal.y) : 0;
    const rayTarget = addScaled(source, normal, rayDistance);
    const targetX = clamp(rayTarget.x, 680, 1160);
    const emitterEnds = [addScaled(source, direction, -43), addScaled(source, direction, 43)].sort((a, b) => a.x - b.x);
    const span = 62 + 92 * (brightness / 100);
    return {
      source, normal, direction, rayTarget, target: point(targetX, 592),
      lampLeft: emitterEnds[0], lampRight: emitterEnds[1],
      poolLeft: targetX - span, poolRight: targetX + span, span,
      enabled: brightness > 0 && reveal > 0
    };
  }

  function drawBeam(ctx, pose, palette, brightness, reveal) {
    const power = (brightness / 100) * reveal;
    const projection = computeBeamProjection(pose, brightness, reveal);
    if (power <= 0.0001) return projection;
    const { direction: d, source, target, lampLeft, lampRight, span } = projection;
    const targetX = target.x;
    const targetY = target.y;
    ctx.save();
    const coneLayer = (scale, peakAlpha) => {
      const half = span * scale;
      const cone = ctx.createLinearGradient(source.x, source.y, targetX, targetY);
      cone.addColorStop(0, `rgba(255,238,207,${peakAlpha * 0.10})`);
      cone.addColorStop(0.48, `rgba(255,224,171,${peakAlpha * 0.72})`);
      cone.addColorStop(0.86, `rgba(250,218,163,${peakAlpha})`);
      cone.addColorStop(1, `rgba(255,224,176,${peakAlpha * 0.12})`);
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lampLeft.x, lampLeft.y);
      ctx.lineTo(targetX - half, targetY);
      ctx.lineTo(targetX + half, targetY);
      ctx.lineTo(lampRight.x, lampRight.y);
      ctx.closePath(); ctx.fill();
    };
    ctx.globalAlpha = power;
    coneLayer(1.58, 0.11);
    coneLayer(1.22, 0.14);
    coneLayer(0.78, 0.18);

    const pool = ctx.createRadialGradient(targetX, targetY - 7, 4, targetX, targetY - 5, span * 1.68);
    pool.addColorStop(0, palette.glow + '55');
    pool.addColorStop(0.38, palette.glow + '38');
    pool.addColorStop(0.72, palette.glow + '16');
    pool.addColorStop(1, palette.glow + '00');
    ctx.globalAlpha = power * 0.72;
    ctx.fillStyle = pool;
    ctx.beginPath(); ctx.ellipse(targetX, targetY - 6, span * 1.68, 31, 0, 0, TAU); ctx.fill();
    const hotPool = ctx.createRadialGradient(targetX, targetY - 6, 2, targetX, targetY - 6, span * 0.72);
    hotPool.addColorStop(0, palette.glow + '56');
    hotPool.addColorStop(0.55, palette.glow + '25');
    hotPool.addColorStop(1, palette.glow + '00');
    ctx.globalAlpha = power * 0.65; ctx.fillStyle = hotPool;
    ctx.beginPath(); ctx.ellipse(targetX, targetY - 6, span * 0.72, 15, 0, 0, TAU); ctx.fill();
    ctx.restore();
    return projection;
  }

  function drawBook(ctx, palette, brightness, reveal) {
    const power = (brightness / 100) * reveal;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.60)'; ctx.beginPath(); ctx.ellipse(1045, 632, 190, 5, 0, 0, TAU); ctx.fill();
    const shadow = ctx.createRadialGradient(1045, 626, 26, 1045, 626, 230);
    shadow.addColorStop(0, 'rgba(0,0,0,0.54)'); shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow; ctx.beginPath(); ctx.ellipse(1045, 626, 235, 20, 0, 0, TAU); ctx.fill();

    // A quiet, open spread sized to the concept lamp's projected pool of light.
    ctx.beginPath();
    ctx.moveTo(851, 588); ctx.lineTo(1045, 579); ctx.lineTo(1045, 625); ctx.lineTo(865, 635);
    ctx.lineTo(845, 624); ctx.closePath();
    ctx.fillStyle = '#242c2d'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(851, 583); ctx.lineTo(1045, 575); ctx.lineTo(1045, 618); ctx.lineTo(867, 629); ctx.closePath();
    const pageL = ctx.createLinearGradient(850, 575, 1045, 630);
    pageL.addColorStop(0, '#c4c2b8'); pageL.addColorStop(0.72, '#e5e0d3'); pageL.addColorStop(1, '#a19b8c');
    ctx.fillStyle = pageL; ctx.fill(); ctx.strokeStyle = 'rgba(22,28,29,0.68)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(1045, 575); ctx.lineTo(1240, 583); ctx.lineTo(1223, 629); ctx.lineTo(1045, 618); ctx.closePath();
    const pageR = ctx.createLinearGradient(1045, 576, 1235, 627);
    pageR.addColorStop(0, '#e8e2d5'); pageR.addColorStop(0.65, '#d7d1c2'); pageR.addColorStop(1, '#8a8478');
    ctx.fillStyle = pageR; ctx.fill(); ctx.strokeStyle = 'rgba(22,28,29,0.68)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(42,47,45,0.32)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(1045, 576); ctx.quadraticCurveTo(1039, 594, 1045, 618); ctx.stroke();

    // The pool warms the page below the emitter; it is clipped to the open spread.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(851, 583); ctx.lineTo(1045, 575); ctx.lineTo(1240, 583); ctx.lineTo(1223, 629); ctx.lineTo(1045, 618); ctx.lineTo(867, 629); ctx.closePath();
    ctx.clip();
    const glow = ctx.createRadialGradient(1048, 593, 12, 1048, 593, 205);
    glow.addColorStop(0, `rgba(255,224,169,${power * 0.30})`);
    glow.addColorStop(0.55, `rgba(241,215,173,${power * 0.16})`);
    glow.addColorStop(1, 'rgba(241,215,173,0)');
    ctx.fillStyle = glow; ctx.fillRect(820, 562, 440, 90);
    ctx.restore();

    ctx.strokeStyle = `rgba(70,72,66,${0.38 + power * 0.25})`; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i += 1) {
      const y = 590 + i * 6;
      ctx.beginPath(); ctx.moveTo(876, y); ctx.lineTo(1004 - i * 2, y - 5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1080, y - 5); ctx.lineTo(1206 - i * 2, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(228,222,208,0.38)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(859, 585); ctx.lineTo(1045, 577); ctx.lineTo(1232, 585); ctx.stroke();
    ctx.restore();
  }

  function drawBase(ctx, palette) {
    ctx.save();
    const contact = ctx.createRadialGradient(700, 615, 38, 700, 615, 160);
    contact.addColorStop(0, 'rgba(0,0,0,0.72)');
    contact.addColorStop(0.65, 'rgba(0,0,0,0.34)');
    contact.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = contact; ctx.beginPath(); ctx.ellipse(700, 615, 160, 7, 0, 0, TAU); ctx.fill();
    const shadow = ctx.createRadialGradient(700, 625, 32, 700, 625, 225);
    shadow.addColorStop(0, 'rgba(0,0,0,0.64)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath(); ctx.ellipse(700, 627, 235, 34, 0, 0, TAU); ctx.fill();

    ctx.beginPath();
    ctx.moveTo(536, 587); ctx.lineTo(787, 587); ctx.lineTo(837, 613); ctx.lineTo(581, 613); ctx.closePath();
    const side = ctx.createLinearGradient(0, 586, 0, 640);
    side.addColorStop(0, palette.mid); side.addColorStop(0.12, palette.dark); side.addColorStop(1, '#12191b');
    ctx.fillStyle = side; ctx.fill();
    ctx.strokeStyle = 'rgba(233,236,224,0.25)'; ctx.lineWidth = 1.2; ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(536, 587); ctx.lineTo(581, 562); ctx.lineTo(813, 562); ctx.lineTo(837, 613); ctx.lineTo(581, 613); ctx.closePath();
    const top = ctx.createLinearGradient(585, 557, 760, 620);
    top.addColorStop(0, palette.bright); top.addColorStop(0.28, palette.mid); top.addColorStop(0.58, '#657276'); top.addColorStop(1, palette.dark);
    ctx.fillStyle = top; ctx.fill();
    ctx.strokeStyle = 'rgba(245,245,227,0.42)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(15,22,24,0.48)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(575, 602); ctx.lineTo(820, 602); ctx.stroke();

    // Touch disc and restrained etched product mark.
    const disc = ctx.createRadialGradient(621, 578, 1, 621, 578, 18);
    disc.addColorStop(0, '#d6ddd4'); disc.addColorStop(0.55, palette.mid); disc.addColorStop(1, '#313b3d');
    ctx.fillStyle = disc; ctx.beginPath(); ctx.ellipse(621, 578, 18, 7, -0.1, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(239,230,205,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = 'rgba(22,28,30,0.78)';
    ctx.font = '600 10px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left'; ctx.fillText('ARC   /   02', 650, 591);
    ctx.restore();
  }

  function drawRod(ctx, a, b, width, palette) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length, ny = dx / length;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.lineWidth = width + 11;
    ctx.beginPath(); ctx.moveTo(a.x + 4, a.y + 7); ctx.lineTo(b.x + 4, b.y + 7); ctx.stroke();
    const grad = ctx.createLinearGradient(a.x + nx * width / 2, a.y + ny * width / 2, a.x - nx * width / 2, a.y - ny * width / 2);
    grad.addColorStop(0, '#252f32'); grad.addColorStop(0.18, palette.mid); grad.addColorStop(0.39, palette.bright);
    grad.addColorStop(0.53, '#748184'); grad.addColorStop(0.73, palette.dark); grad.addColorStop(1, '#1c2528');
    ctx.strokeStyle = grad; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(247,247,231,0.56)'; ctx.lineWidth = Math.max(1.2, width * 0.045);
    ctx.beginPath(); ctx.moveTo(a.x + nx * width * 0.27, a.y + ny * width * 0.27); ctx.lineTo(b.x + nx * width * 0.27, b.y + ny * width * 0.27); ctx.stroke();
    ctx.strokeStyle = 'rgba(12,18,20,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(a.x - nx * width * 0.34, a.y - ny * width * 0.34); ctx.lineTo(b.x - nx * width * 0.34, b.y - ny * width * 0.34); ctx.stroke();
    ctx.restore();
  }

  function drawJoint(ctx, p, radius, palette) {
    ctx.save();
    const g = ctx.createRadialGradient(p.x - radius * 0.33, p.y - radius * 0.38, 2, p.x, p.y, radius * 1.38);
    g.addColorStop(0, palette.edge); g.addColorStop(0.23, palette.mid); g.addColorStop(0.56, palette.dark); g.addColorStop(1, '#11181a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, TAU); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(235,224,196,0.58)'; ctx.stroke();
    ctx.fillStyle = palette.accent; ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.21, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(240,239,221,0.58)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, radius * 0.64, -0.75, 1.9); ctx.stroke();
    ctx.restore();
  }

  function drawHead(ctx, p, angle, palette, brightness, reveal) {
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(angle);
    // Drop shadow and curved extruded shell, drawn in local coordinates.
    ctx.translate(0, 4);
    ctx.beginPath();
    ctx.moveTo(-19, -19); ctx.quadraticCurveTo(-5, -31, 19, -28); ctx.lineTo(119, -23);
    ctx.quadraticCurveTo(134, -16, 132, 4); ctx.lineTo(123, 26); ctx.lineTo(12, 22);
    ctx.quadraticCurveTo(-16, 18, -19, -3); ctx.closePath();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
    ctx.translate(0, -4);
    const shell = ctx.createLinearGradient(0, -30, 0, 28);
    shell.addColorStop(0, palette.bright); shell.addColorStop(0.25, palette.mid); shell.addColorStop(0.57, '#5d6a6d'); shell.addColorStop(0.9, palette.dark); shell.addColorStop(1, '#20282a');
    ctx.beginPath();
    ctx.moveTo(-17, -19); ctx.quadraticCurveTo(-4, -31, 20, -28); ctx.lineTo(117, -23);
    ctx.quadraticCurveTo(132, -17, 132, -3); ctx.lineTo(123, 24); ctx.lineTo(12, 21);
    ctx.quadraticCurveTo(-15, 17, -17, -3); ctx.closePath();
    ctx.fillStyle = shell; ctx.fill(); ctx.strokeStyle = 'rgba(242,238,219,0.44)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(248,245,227,0.46)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(11, -21); ctx.lineTo(110, -17); ctx.stroke();
    ctx.strokeStyle = 'rgba(24,31,33,0.54)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(22, -25); ctx.lineTo(24, 19); ctx.moveTo(108, -22); ctx.lineTo(107, 21); ctx.stroke();

    const lampPower = reveal * brightness / 100;
    const emitter = ctx.createLinearGradient(0, 12, 0, 23);
    emitter.addColorStop(0, `rgba(255,237,193,${lampPower * 0.44})`);
    emitter.addColorStop(1, `rgba(255,218,151,${lampPower * 0.84})`);
    ctx.beginPath(); ctx.moveTo(27, 13); ctx.lineTo(105, 16); ctx.lineTo(101, 23); ctx.lineTo(30, 21); ctx.closePath();
    ctx.fillStyle = emitter; ctx.fill();
    ctx.fillStyle = palette.accent; ctx.beginPath(); ctx.ellipse(120, 1, 5, 21, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(230,237,226,0.62)'; ctx.beginPath(); ctx.ellipse(-10, -3, 8, 10, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawLeader(ctx, anchor, label, value, x, y, route = null) {
    ctx.save();
    ctx.strokeStyle = 'rgba(218,226,213,0.58)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(anchor.x, anchor.y);
    if (route) {
      ctx.lineTo(route.x, anchor.y); ctx.lineTo(route.x, route.y); ctx.lineTo(x - 11, route.y);
    } else ctx.lineTo(x - 11, y - 8);
    ctx.stroke();
    ctx.fillStyle = '#d8c9a9'; ctx.beginPath(); ctx.arc(anchor.x, anchor.y, 3.5, 0, TAU); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(225,230,219,0.62)';
    ctx.font = '500 12px "Segoe UI", sans-serif'; ctx.fillText(label.toUpperCase(), x, y - 12);
    ctx.fillStyle = '#f0eee1'; ctx.font = '500 17px "Segoe UI", "Microsoft YaHei", sans-serif'; ctx.fillText(value, x, y + 9);
    ctx.restore();
  }

  function drawOverlay(ctx, pose, frame, config, palette) {
    const open = pose.openness;
    const light = smooth(174, 241, frame);
    const closing = smooth(351, 397, frame);
    const stage = frame < 72 ? 0 : frame < 156 ? 1 : frame < 252 ? 2 : frame < 350 ? 3 : 4;
    const titles = [
      ['收纳时，安静合拢', '一束光，先从桌面退场。'],
      ['展开你的阅读时刻', '两处铰点，慢慢找到方向。'],
      ['把光落在页边', '灯臂与灯头，各自转向需要。'],
      ['一页，又一页', '柔光落下，让视线停得更久。'],
      ['弧光 02', '留一处光，给慢下来的时间。']
    ][stage];

    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(221,229,219,0.68)';
    ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.fillText('STUDIO OBJECTS     /     LIGHT STUDY 02', 82, 62);
    ctx.fillStyle = 'rgba(221,229,219,0.33)'; ctx.fillRect(82, 80, 39, 1);
    ctx.fillStyle = '#f0eee2';
    ctx.font = stage === 4 ? '500 61px "Segoe UI", "Microsoft YaHei", sans-serif' : '500 42px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(titles[0], 82, 139);
    ctx.fillStyle = 'rgba(224,229,219,0.70)'; ctx.font = '400 17px "Segoe UI", "Microsoft YaHei", sans-serif';
    ctx.fillText(titles[1], 84, 176);

    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(224,229,219,0.68)';
    ctx.font = '500 12px "Segoe UI", sans-serif'; ctx.fillText('DESIGN FILM   /   18 SEC', 1358, 62);
    ctx.font = '400 24px "Segoe UI", sans-serif'; ctx.fillStyle = '#f0eee1';
    ctx.fillText(String(frame).padStart(3, '0'), 1358, 100);

    if (open > 0.56 && frame < 350) {
      drawLeader(ctx, pose.elbow, 'PRIMARY HINGE', '01 / lift axis', 484, 320, { x: 458, y: 321 });
    }
    if (frame >= 164 && frame < 350) {
      const headAnchor = addScaled(pose.wrist, unit(pose.headAngle), 72);
      drawLeader(ctx, headAnchor, 'TILTING HEAD', `${Math.round(Math.abs(pose.headAngle) * 57.3)}° / aim`, 1110, 451);
    }

    ctx.fillStyle = 'rgba(222,228,218,0.55)'; ctx.textAlign = 'left';
    ctx.font = '500 12px "Segoe UI", "Microsoft YaHei", "SimHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
    ctx.fillText('CONCEPT STUDY     ·     SYNTHETIC BRIEF / NOT MEASURED', 82, 752);
    ctx.fillStyle = 'rgba(222,228,218,0.42)'; ctx.textAlign = 'right';
    ctx.fillText(PALETTES[config.palette].label + '     /     ' + String(config.brightness).padStart(2, '0') + '%', 1358, 752);

    const number = ['01', '02', '03', '04', '05'][stage];
    const stageNames = ['FOLD', 'UNFOLD', 'AIM', 'READ', 'SIGNATURE'];
    ctx.textAlign = 'right'; ctx.fillStyle = '#d5bd91'; ctx.font = '500 13px "Segoe UI", sans-serif';
    ctx.fillText(number + '   /   ' + stageNames[stage], 1358, 700);
    ctx.fillStyle = 'rgba(230,230,218,0.30)'; ctx.fillRect(82, 711, 1276, 1);
    ctx.fillStyle = 'rgba(215,220,210,0.14)'; ctx.fillRect(82, 711, 1276, 2);
    ctx.fillStyle = '#d4be97'; ctx.fillRect(82, 711, 1276 * frame / (TOTAL_FRAMES - 1), 2);
    if (light > 0.15 && stage === 3) {
      ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(238,230,207,0.87)'; ctx.font = '500 16px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText(`光感设定   ${config.brightness}%`, 1058, 658);
      ctx.fillStyle = 'rgba(230,227,211,0.54)'; ctx.font = '400 12px "Segoe UI", sans-serif';
      ctx.fillText('3 TOUCH LEVELS  ·  CONCEPT ONLY', 1060, 678);
    }

    // Subtle end-card lift remains part of the same uninterrupted stage.
    if (closing > 0.01) {
      ctx.globalAlpha = closing * 0.055;
      ctx.fillStyle = '#e7d1a5'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    ctx.restore();
  }

  function renderFrame(ctx, frame, requestedConfig = {}) {
    const f = clamp(Math.round(Number(frame) || 0), 0, TOTAL_FRAMES - 1);
    const config = resolveConfig(requestedConfig);
    const palette = PALETTES[config.palette];
    const pose = computePoseAtFrame(f);
    const beamReveal = smooth(176, 235, f);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawBackground(ctx, f);
    const hero = (p) => heroPoint(p);
    const heroPose = { ...pose, root: hero(pose.root), elbow: hero(pose.elbow), wrist: hero(pose.wrist), nose: hero(pose.nose) };
    ctx.save();
    ctx.translate(0, HERO_SHIFT_Y);
    ctx.translate(HERO_PIVOT.x, HERO_PIVOT.y); ctx.scale(HERO_SCALE, HERO_SCALE); ctx.translate(-HERO_PIVOT.x, -HERO_PIVOT.y);
    drawBeam(ctx, pose, palette, config.brightness, beamReveal);
    drawBook(ctx, palette, config.brightness, beamReveal);
    drawBase(ctx, palette);
    drawRod(ctx, pose.root, pose.elbow, 23, palette);
    drawRod(ctx, pose.elbow, pose.wrist, 21, palette);
    drawHead(ctx, pose.wrist, pose.headAngle, palette, config.brightness, beamReveal);
    drawJoint(ctx, pose.root, 23, palette);
    drawJoint(ctx, pose.elbow, 22, palette);
    drawJoint(ctx, pose.wrist, 17, palette);
    ctx.restore();
    drawOverlay(ctx, heroPose, f, config, palette);
    return { frame: f, config, pose };
  }

  const api = Object.freeze({
    width: WIDTH, height: HEIGHT, fps: FPS, totalFrames: TOTAL_FRAMES, durationSeconds: DURATION_SECONDS,
    palettes: PALETTES, resolveConfig, computePoseAtFrame, computeBeamProjection,
    renderFrame: (ctx, frame, requestedConfig) => renderFrame(ctx, frame, requestedConfig)
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') {
    const canvas = document.getElementById('film');
    const ctx = canvas.getContext('2d', { alpha: false });
    const playButton = document.getElementById('play');
    const seek = document.getElementById('seek');
    const frameReadout = document.getElementById('frame-readout');
    const timeReadout = document.getElementById('time-readout');
    const paletteSelect = document.getElementById('palette');
    const brightness = document.getElementById('brightness');
    const brightnessReadout = document.getElementById('brightness-readout');
    const status = document.getElementById('export-status');
    let currentFrame = 0;
    let playing = false;
    let rafId = 0;
    let lastRaf = 0;

    const currentConfig = () => ({ palette: paletteSelect.value, brightness: Number(brightness.value) });
    const timecode = (frame) => {
      const seconds = Math.floor(frame / FPS);
      const remainder = Math.floor((frame % FPS) * 100 / FPS);
      return `00:${String(seconds).padStart(2, '0')}.${String(remainder).padStart(2, '0')}`;
    };
    const paint = (frame) => {
      currentFrame = clamp(Math.round(frame), 0, TOTAL_FRAMES - 1);
      renderFrame(ctx, currentFrame, currentConfig());
      seek.value = String(currentFrame);
      frameReadout.textContent = `${String(currentFrame + 1).padStart(3, '0')} / 432`;
      timeReadout.textContent = `${timecode(currentFrame)}  /  00:18.00`;
    };
    const setPlaying = (value) => {
      playing = value;
      playButton.textContent = value ? 'Pause' : 'Play';
      playButton.setAttribute('aria-label', value ? '暂停影片' : '播放影片');
      if (value) { lastRaf = performance.now(); rafId = requestAnimationFrame(tick); }
      else cancelAnimationFrame(rafId);
    };
    const tick = (now) => {
      if (!playing) return;
      const elapsed = now - lastRaf;
      if (elapsed >= 1000 / FPS) {
        const steps = Math.floor(elapsed / (1000 / FPS));
        lastRaf += steps * (1000 / FPS);
        if (currentFrame + steps >= TOTAL_FRAMES - 1) {
          paint(TOTAL_FRAMES - 1); setPlaying(false); return;
        }
        paint(currentFrame + steps);
      }
      rafId = requestAnimationFrame(tick);
    };

    const playFromStart = () => {
      setPlaying(false);
      paint(0);
      setPlaying(true);
    };
    playButton.addEventListener('click', () => {
      if (!playing && currentFrame === TOTAL_FRAMES - 1) playFromStart();
      else setPlaying(!playing);
    });
    document.getElementById('step-back').addEventListener('click', () => { setPlaying(false); paint(currentFrame - 1); });
    document.getElementById('step-forward').addEventListener('click', () => { setPlaying(false); paint(currentFrame + 1); });
    document.getElementById('replay').addEventListener('click', playFromStart);
    seek.addEventListener('input', () => { setPlaying(false); paint(Number(seek.value)); });
    paletteSelect.addEventListener('change', () => paint(currentFrame));
    brightness.addEventListener('input', () => {
      brightnessReadout.textContent = `${brightness.value}%`;
      paint(currentFrame);
    });
    document.querySelectorAll('[data-frame]').forEach((button) => {
      button.addEventListener('click', () => { setPlaying(false); paint(Number(button.dataset.frame)); });
    });

    document.getElementById('save-cover').addEventListener('click', () => {
      const savedFrame = currentFrame;
      paint(savedFrame);
      canvas.toBlob((blob) => {
        if (!blob) { status.textContent = '浏览器无法生成 PNG；请检查文件下载权限后重试。'; return; }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a'); link.href = url; link.download = `arc-02-frame-${String(savedFrame + 1).padStart(3, '0')}.png`;
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
        status.textContent = `已生成第 ${savedFrame + 1} 帧 PNG，请查看浏览器下载记录。`;
      }, 'image/png');
    });

    let allowTimestampedExport = true;
    async function exportOffline() {
      if (!allowTimestampedExport || !window.ArcWebM || !window.VideoEncoder) return false;
      setPlaying(false);
      const userFrame = currentFrame;
      const stop = document.getElementById('cancel-export');
      const controls = Array.from(document.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled)')).filter(e => e !== stop);
      let cancelled = false;
      const cancel = () => { cancelled = true; status.textContent = '正在取消编码…'; };
      controls.forEach(e => { e.disabled = true; });
      stop.hidden = false;
      const cancelOnEsc = (event) => {
        if (event.key === 'Escape') { event.preventDefault(); cancel(); }
      };
      stop.addEventListener('click',cancel);
      stop.focus({preventScroll:true});
      document.addEventListener('keydown',cancelOnEsc);
      status.textContent = '正在准备逐帧编码…';
      try {
        const output = await window.ArcWebM.encode(canvas,{
          fps: FPS, count: TOTAL_FRAMES, draw: paint,
          progress: n => { status.textContent = '逐帧编码 · ' + n + ' / ' + TOTAL_FRAMES + ' · Esc 取消'; },
          isCancelled: () => cancelled
        });
        if (cancelled) { status.textContent = '已取消，未创建下载。'; return true; }
        if (!output) return false;
        const url = URL.createObjectURL(output);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'arc-02-' + currentConfig().palette + '-' + currentConfig().brightness + '-432f.webm';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        status.textContent = '逐帧版已生成 · 432 帧 · 24 fps · 18 秒 · 无声 WebM。';
        return true;
      } catch (e) {
        if (cancelled) { status.textContent = '已取消，未创建下载。'; return true; }
        allowTimestampedExport = false;
        status.textContent = '逐帧编码不可用。再次点下载可尝试实时录制，或使用随附的 18 秒 MP4。';
        return true;
      } finally {
        document.removeEventListener('keydown',cancelOnEsc);
        stop.removeEventListener('click', cancel);
        stop.hidden = true;
        controls.forEach(e => { e.disabled = false; });
        document.getElementById('save-film').focus({preventScroll:true});
        paint(userFrame);
      }
    }

    document.getElementById('save-film').addEventListener('click', async () => {
      if (await exportOffline()) return;
      if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
        status.textContent = '当前浏览器没有 Canvas 视频录制能力。封面 PNG 可正常导出；请用桌面版 Edge 或 Chrome 再试。';
        return;
      }
      const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1.42E01E', 'video/mp4'];
      const mimeType = candidates.find((mime) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(mime));
      if (!mimeType) {
        status.textContent = '当前浏览器未报告兼容的无声视频编码器。封面 PNG 仍可导出；请在桌面版 Edge 或 Chrome 试用。';
        return;
      }
      setPlaying(false);
      const exportButton = document.getElementById('save-film');
      exportButton.disabled = true;
      let stream;
      try { stream = canvas.captureStream(0); }
      catch (error) {
        exportButton.disabled = false;
        status.textContent = `浏览器拒绝采集画布：${error.message || '本地文件无法创建视频流'}。封面 PNG 仍可用。`;
        return;
      }
      let track = stream.getVideoTracks()[0];
      const manualCapture = Boolean(track && typeof track.requestFrame === 'function');
      if (!manualCapture) {
        stream.getTracks().forEach((item) => item.stop());
        try { stream = canvas.captureStream(FPS); track = stream.getVideoTracks()[0]; }
        catch (error) {
          exportButton.disabled = false;
          status.textContent = `无法启动实时画布采集：${error.message || '请改用封面 PNG 导出'}。`;
          return;
        }
      }
      const pausedFrame = currentFrame;
      const locked = Array.from(document.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled)'));
      const chunks = [];
      let recorder;
      try {
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
      } catch (error) {
        stream.getTracks().forEach((item) => item.stop()); exportButton.disabled = false;
        status.textContent = `无法创建视频编码器：${error.message || '浏览器拒绝录制'}`; return;
      }
      const format = mimeType.includes('mp4') ? 'MP4' : 'WebM';
      let issue = '';
      let timer = 0;
      let completed = false;
      const resetView = () => {
        clearTimeout(timer);
        stream.getTracks().forEach((item) => item.stop());
        locked.forEach(control => { control.disabled = false; });
        exportButton.disabled = false;
        paint(pausedFrame);
        document.removeEventListener('visibilitychange', onVisibility);
      };
      const abort = (message) => {
        issue = message;
        clearTimeout(timer);
        if (recorder.state !== 'inactive') recorder.stop();
      };
      const onVisibility = () => {
        if (document.hidden && !completed) abort('页面已转到后台，录制已取消。回到前台后请重新导出。');
      };
      locked.forEach(control => { control.disabled = true; });
      document.addEventListener('visibilitychange', onVisibility);
      status.textContent = '正在录制无声 ' + format + '，请保持页面在前台。';
      recorder.ondataavailable = (event) => { if (event.data && event.data.size) chunks.push(event.data); };
      recorder.onerror = (event) => abort('视频录制中断，' + (event.error?.message || '请改用随附 MP4 或导出 PNG。'));
      recorder.onstop = () => {
        resetView();
        const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
        if (issue || !completed || !blob.size) {
          status.textContent = issue || '未获得完整视频，请用随附 MP4 或导出 PNG。';
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'arc-02-preview.' + (format === 'MP4' ? 'mp4' : 'webm');
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
        status.textContent = '无声 ' + format + ' 已生成。录制时长依浏览器而定，精确 18 秒版见随附 MP4。';
      };
      let i = 0;
      try {
        paint(0);
        recorder.start(250);
      } catch (error) {
        resetView();
        status.textContent = '编码器未能启动，请改用随附 MP4 或导出 PNG。';
        return;
      }
      const start = performance.now();
      const exportNext = () => {
        if (issue || recorder.state === 'inactive') return;
        try {
          paint(i);
          if (manualCapture) track.requestFrame();
        } catch (error) {
          abort('画布采集失败，请改用随附 MP4 或导出 PNG。');
          return;
        }
        i++;
        if (i % FPS === 0) status.textContent = '录制 ' + format + ' · 输入帧 ' + i + ' / ' + TOTAL_FRAMES + ' · 请保持前台';
        // Use one time origin, so drawing time is not added to every interval.
        const next = Math.max(1, start + i * 1000 / FPS - performance.now());
        if (i < TOTAL_FRAMES) timer = setTimeout(exportNext, next);
        else timer = setTimeout(() => {
          completed = true;
          if (recorder.state !== 'inactive') recorder.stop();
        }, Math.max(1000 / FPS, next));
      };
      exportNext();
    });

    const publicAPI = Object.freeze({
      renderFrame: (frame, config) => renderFrame(ctx, frame, config),
      computePoseAtFrame,
      computeBeamProjection,
      width: WIDTH, height: HEIGHT, fps: FPS, totalFrames: TOTAL_FRAMES, durationSeconds: DURATION_SECONDS
    });
    window.OrbitFilm = publicAPI;
    paint(0);
  }
})();
