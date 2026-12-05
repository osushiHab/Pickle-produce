/* フロア図エンジン ── 会場形状・座席ブロック・設備アイコンをSVGで描く */
window.TS_MAP = (() => {
  const VIEW = { w: 1000, h: 680 };

  const R = (x, y, w, h, r = 4) => ({ t: 'rect', x, y, w, h, r });
  const E = (cx, cy, rx, ry) => ({ t: 'ellipse', cx, cy, rx, ry });
  const P = (pts) => ({ t: 'poly', pts });

  function octagon(cx, cy, rx, ry, k = 0.29) {
    const x0 = cx - rx, x3 = cx + rx, y0 = cy - ry, y3 = cy + ry;
    const x1 = cx - rx * k, x2 = cx + rx * k;
    const y1 = cy - ry * k, y2 = cy + ry * k;
    return P([[x1, y0], [x2, y0], [x3, y1], [x3, y2], [x2, y3], [x1, y3], [x0, y2], [x0, y1]]);
  }

  function shapeSvg(sh, cls, extra = '') {
    const c = cls ? ` class="${cls}"` : '';
    if (sh.t === 'rect') {
      return `<rect x="${sh.x}" y="${sh.y}" width="${sh.w}" height="${sh.h}" rx="${sh.r || 0}"${c} ${extra}/>`;
    }
    if (sh.t === 'ellipse') {
      return `<ellipse cx="${sh.cx}" cy="${sh.cy}" rx="${sh.rx}" ry="${sh.ry}"${c} ${extra}/>`;
    }
    if (sh.t === 'poly') {
      return `<polygon points="${sh.pts.map((p) => p.join(',')).join(' ')}"${c} ${extra}/>`;
    }
    if (sh.t === 'path') return `<path d="${sh.d}"${c} ${extra}/>`;
    return '';
  }

  function centerOf(sh) {
    if (sh.t === 'rect') return { x: sh.x + sh.w / 2, y: sh.y + sh.h / 2 };
    if (sh.t === 'ellipse') return { x: sh.cx, y: sh.cy };
    if (sh.t === 'poly') {
      const n = sh.pts.length;
      return {
        x: sh.pts.reduce((a, p) => a + p[0], 0) / n,
        y: sh.pts.reduce((a, p) => a + p[1], 0) / n
      };
    }
    return { x: 500, y: 340 };
  }

  /* ---------- 会場形状ごとのレイアウト ---------- */

  function domeLayout(stage) {
    const field = E(500, 352, 268, 152);
    const layers = [
      { role: 'stand', id: 'stand-2f', shape: E(500, 352, 452, 302), label: '2F', pos: [93, 352], rot: -90 },
      { role: 'stand', id: 'stand-1f', shape: E(500, 352, 362, 230), label: '1F', pos: [185, 352], rot: -90 },
      { role: 'floor', shape: field }
    ];
    let blocks; let stageShape; let extras = [];
    if (stage === 'center') {
      stageShape = R(438, 306, 124, 88, 6);
      blocks = [
        { id: 'arena-rear', shape: R(398, 232, 204, 58, 4), label: 'アリーナ後方', pos: [500, 261] },
        { id: 'arena-front', pieces: [R(300, 262, 62, 180, 4), R(638, 262, 62, 180, 4), R(350, 446, 300, 40, 4)], pos: [500, 470] },
        { id: 'vip', pieces: [R(378, 300, 56, 104, 4), R(566, 300, 56, 104, 4), R(438, 400, 124, 40, 4)], pos: [500, 424] }
      ];
    } else {
      stageShape = R(348, 204, 304, 56, 3);
      blocks = [
        { id: 'vip', shape: R(420, 268, 160, 46, 4), label: 'VIP', pos: [500, 291] },
        { id: 'arena-front', shape: R(322, 316, 356, 76, 4), label: 'アリーナ前方', pos: [500, 354] },
        { id: 'arena-rear', shape: R(292, 394, 416, 84, 4), label: 'アリーナ後方', pos: [500, 436] }
      ];
      if (stage === 'runway') {
        extras = [R(474, 260, 52, 152, 2), E(500, 426, 34, 28)];
      }
    }
    return { layers, blocks, stage: stageShape, extras, field, room: E(500, 352, 468, 318) };
  }

  function arenaLayout(stage) {
    const field = R(200, 155, 600, 370, 26);
    const layers = [
      { role: 'stand', id: 'stand-2f', shape: R(55, 45, 890, 590, 58), label: '2F', pos: [95, 352], rot: -90 },
      { role: 'stand', id: 'stand-1f', shape: R(135, 100, 730, 480, 50), label: '1F', pos: [167, 352], rot: -90 },
      { role: 'floor', shape: field }
    ];
    let blocks; let stageShape; let extras = [];
    if (stage === 'center') {
      stageShape = R(440, 312, 120, 86, 6);
      blocks = [
        { id: 'arena-rear', shape: R(400, 238, 200, 60, 4), label: 'アリーナ後方', pos: [500, 268] },
        { id: 'arena-front', pieces: [R(300, 270, 64, 174, 4), R(636, 270, 64, 174, 4), R(352, 450, 296, 34, 4)], pos: [500, 470] },
        { id: 'vip', pieces: [R(380, 306, 54, 100, 4), R(566, 306, 54, 100, 4), R(440, 404, 120, 38, 4)], pos: [500, 424] }
      ];
    } else {
      stageShape = R(330, 162, 340, 62, 4);
      blocks = [
        { id: 'vip', shape: R(410, 236, 180, 48, 4), label: 'VIP', pos: [500, 260] },
        { id: 'arena-front', shape: R(318, 292, 364, 82, 4), label: 'アリーナ前方', pos: [500, 333] },
        { id: 'arena-rear', shape: R(276, 382, 448, 92, 4), label: 'アリーナ後方', pos: [500, 428] }
      ];
      if (stage === 'runway') extras = [R(474, 222, 52, 156, 2), E(500, 394, 34, 28)];
    }
    return { layers, blocks, stage: stageShape, extras, field, room: R(45, 35, 910, 610, 64) };
  }

  function octagonLayout(stage) {
    const field = octagon(500, 352, 262, 158);
    const layers = [
      { role: 'stand', id: 'stand-2f', shape: octagon(500, 352, 450, 300), label: '2F', pos: [95, 352], rot: -90 },
      { role: 'stand', id: 'stand-1f', shape: octagon(500, 352, 360, 230), label: '1F', pos: [189, 352], rot: -90 },
      { role: 'floor', shape: field }
    ];
    let blocks; let stageShape; let extras = [];
    if (stage === 'center') {
      stageShape = R(440, 306, 120, 86, 6);
      blocks = [
        { id: 'arena-rear', shape: R(400, 242, 200, 52, 4), label: 'アリーナ後方', pos: [500, 268] },
        { id: 'arena-front', pieces: [R(304, 272, 62, 166, 4), R(634, 272, 62, 166, 4), R(356, 442, 288, 34, 4)], pos: [500, 462] },
        { id: 'vip', pieces: [R(382, 304, 54, 96, 4), R(564, 304, 54, 96, 4), R(440, 398, 120, 36, 4)], pos: [500, 416] }
      ];
    } else {
      stageShape = R(348, 206, 304, 56, 3);
      blocks = [
        { id: 'vip', shape: R(418, 266, 164, 44, 4), label: 'VIP', pos: [500, 288] },
        { id: 'arena-front', shape: R(320, 314, 360, 74, 4), label: 'アリーナ前方', pos: [500, 351] },
        { id: 'arena-rear', shape: R(288, 392, 424, 82, 4), label: 'アリーナ後方', pos: [500, 433] }
      ];
      if (stage === 'runway') extras = [R(474, 262, 52, 146, 2), E(500, 420, 32, 26)];
    }
    return { layers, blocks, stage: stageShape, extras, field, room: octagon(500, 352, 466, 314) };
  }

  function hallLayout(stage) {
    const layers = [
      { role: 'floor', id: 'floor', shape: R(200, 196, 600, 262, 10), label: 'アリーナ', pos: [500, 400] },
      { role: 'block', id: 'vip', shape: R(408, 204, 184, 54, 4), label: 'VIP', pos: [500, 231] },
      { role: 'stand', id: 'stand-1f', shape: R(178, 458, 644, 102, 8), label: '1F SEAT', pos: [500, 509] },
      { role: 'stand', id: 'stand-2f', shape: R(148, 560, 704, 64, 8), label: '2F BALCONY', pos: [500, 592] }
    ];
    const stageShape = stage === 'center' ? R(438, 292, 124, 86, 5) : R(255, 92, 490, 86, 4);
    const house = stage === 'center' ? null : R(238, 62, 524, 130, 6);
    const extras = stage === 'runway' ? [R(474, 178, 52, 120, 2), E(500, 310, 30, 24)] : [];
    return {
      layers, blocks: [], stage: stageShape, house, extras,
      field: R(200, 196, 600, 262, 10),
      room: R(60, 40, 880, 600, 14)
    };
  }

  function livehouseLayout(stage) {
    const layers = [
      { role: 'floor', id: 'standing', shape: R(130, 224, 740, 338, 8), label: 'STANDING', pos: [500, 500] },
      { role: 'stand', id: 'balcony', shape: R(130, 566, 740, 58, 6), label: '2F BALCONY', pos: [500, 595] }
    ];
    if (stage === 'center') layers.push({ role: 'block', id: 'vip', pieces: [R(300, 300, 80, 110, 4), R(620, 300, 80, 110, 4)], pos: [340, 355] });
    else layers.push({ role: 'block', id: 'vip', shape: R(330, 232, 340, 84, 6), label: 'VIP STANDING', pos: [500, 274] });
    const stageShape = stage === 'center' ? R(430, 312, 140, 96, 6) : R(258, 88, 484, 120, 6);
    const extras = stage === 'runway' ? [R(476, 208, 48, 130, 2), E(500, 352, 28, 22)] : [];
    return { layers, blocks: [], stage: stageShape, extras, field: R(130, 224, 740, 338, 8), room: R(90, 55, 820, 590, 10) };
  }

  const LAYOUTS = {
    dome: domeLayout, arena: arenaLayout, octagon: octagonLayout,
    hall: hallLayout, livehouse: livehouseLayout
  };

  function build(venue, stage) {
    const fn = LAYOUTS[venue.shape] || domeLayout;
    const geo = fn(stage || 'end');
    geo.venue = venue;
    geo.stageForm = stage || 'end';
    // エリアのアンカー（席ハイライト用）
    const anchors = {};
    const pushAnchor = (id, pos, sh) => {
      if (!id || anchors[id]) return;
      if (pos) anchors[id] = { x: pos[0], y: pos[1] };
      else if (sh) anchors[id] = centerOf(sh);
      else if (sh === undefined) anchors[id] = { x: 500, y: 340 };
    };
    geo.layers.forEach((l) => pushAnchor(l.id, l.pos, l.shape || (l.pieces && l.pieces[0])));
    (geo.blocks || []).forEach((b) => pushAnchor(b.id, b.pos, b.shape || (b.pieces && b.pieces[0])));
    geo.anchors = anchors;
    return geo;
  }

  /* ---------- 設備アイコン ---------- */

  function icon(kind) {
    switch (kind) {
      case 'pa-main':
        return `<rect class="eq-bracket" x="-16" y="-34" width="32" height="5" rx="2"/>
          <rect class="eq-box" x="-15" y="-28" width="30" height="9" rx="1.5"/>
          <rect class="eq-box" x="-15" y="-17" width="30" height="9" rx="1.5"/>
          <rect class="eq-box" x="-15" y="-6" width="30" height="9" rx="1.5"/>`;
      case 'pa-sub':
        return `<rect class="eq-box" x="-16" y="-10" width="32" height="26" rx="2"/>
          <circle class="eq-hole" cx="-6" cy="3" r="4.2"/><circle class="eq-hole" cx="7" cy="3" r="4.2"/>`;
      case 'pa-delay':
        return `<rect class="eq-box" x="-13" y="-14" width="26" height="16" rx="2"/>
          <circle class="eq-hole" cx="0" cy="-6" r="3.4"/>
          <line class="eq-line" x1="0" y1="2" x2="0" y2="12"/>
          <line class="eq-line" x1="-7" y1="12" x2="7" y2="12"/>`;
      case 'pa-foh':
        return `<rect class="eq-box" x="-24" y="-12" width="48" height="24" rx="2"/>
          <line class="eq-line" x1="-18" y1="6" x2="-18" y2="-2"/><line class="eq-line" x1="-6" y1="6" x2="-6" y2="-4"/>
          <line class="eq-line" x1="6" y1="6" x2="6" y2="-1"/><line class="eq-line" x1="18" y1="6" x2="18" y2="-5"/>`;
      case 'pa-monitor':
        return `<path class="eq-box" d="M-16,10 L16,10 L11,-4 L-11,-4 Z"/>`;
      case 'truss':
        return `<rect class="eq-bracket" x="-52" y="-8" width="104" height="16" rx="3"/>
          <line class="eq-line" x1="-38" y1="-8" x2="-30" y2="8"/><line class="eq-line" x1="-16" y1="-8" x2="-8" y2="8"/>
          <line class="eq-line" x1="6" y1="-8" x2="14" y2="8"/><line class="eq-line" x1="28" y1="-8" x2="36" y2="8"/>
          <circle class="eq-lamp" cx="-40" cy="0" r="3.2"/><circle class="eq-lamp" cx="0" cy="0" r="3.2"/><circle class="eq-lamp" cx="40" cy="0" r="3.2"/>`;
      case 'moving':
        return `<circle class="eq-box" cx="0" cy="0" r="9"/><circle class="eq-lamp" cx="0" cy="0" r="4"/>`;
      case 'pinspot':
        return `<circle class="eq-box" cx="0" cy="0" r="6"/><circle class="eq-lamp" cx="0" cy="0" r="2.4"/>`;
      case 'laser':
        return `<rect class="eq-box" x="-10" y="-9" width="20" height="18" rx="2"/>
          <line class="eq-lamp-line" x1="0" y1="0" x2="-9" y2="-9"/><line class="eq-lamp-line" x1="0" y1="0" x2="9" y2="-9"/>`;
      case 'led':
        return `<rect class="eq-box eq-screen" x="-30" y="-17" width="60" height="34" rx="2"/>
          <rect class="eq-screen-in" x="-26" y="-13" width="52" height="26" rx="1"/>
          <line class="eq-line" x1="-13" y1="-13" x2="-13" y2="13"/><line class="eq-line" x1="0" y1="-13" x2="0" y2="13"/><line class="eq-line" x1="13" y1="-13" x2="13" y2="13"/>`;
      default:
        return `<rect class="eq-box" x="-10" y="-10" width="20" height="20" rx="3"/>`;
    }
  }

  const LIGHT_KINDS = { truss: 1, moving: 1, pinspot: 1, laser: 1, led: 1 };

  function fanMarkup(item, stageY, stageBottom) {
    if (LIGHT_KINDS[item.kind]) {
      const spread = item.kind === 'pinspot' ? 22 : item.kind === 'laser' ? 150 : 96;
      const reach = item.kind === 'pinspot' ? 260 : 230;
      const dir = item.y >= 470 ? -1 : 1;
      const y0 = dir > 0 ? Math.max(item.y, stageBottom || item.y) : item.y;
      return `<polygon class="beam beam--${item.kind}" points="${item.x},${y0} ${item.x - spread},${y0 + reach * dir} ${item.x + spread},${y0 + reach * dir}"/>`;
    }
    if (item.kind === 'pa-main' || item.kind === 'pa-delay') {
      const dir = item.kind === 'pa-delay' ? (item.y < stageY ? 1 : -1) : 1;
      const spread = item.kind === 'pa-delay' ? 150 : 190;
      const reach = item.kind === 'pa-delay' ? 250 : 300;
      return `<polygon class="sound-fan" points="${item.x},${item.y} ${item.x - spread},${item.y + reach * dir} ${item.x + spread},${item.y + reach * dir}"/>`;
    }
    if (item.kind === 'pa-sub') {
      return `<circle class="sub-pulse" cx="${item.x}" cy="${item.y + 30}" r="46"/>`;
    }
    return '';
  }

  /* ---------- 描画 ---------- */

  function render(geo, opts = {}) {
    const uid = opts.uid || 'm1';
    const items = opts.items || [];
    const selected = opts.selected || null;
    const seatArea = opts.seatArea || null;
    const showCoverage = opts.coverage !== false;
    const hidden = opts.hidden || {};
    const stageY = geo.stage ? centerOf(geo.stage).y : 240;
    const clipId = `clip-${uid}`;

    const defs = `
      <defs>
        <pattern id="seats-${uid}" width="16" height="13" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="1.7"/><circle cx="12" cy="10" r="1.7"/>
        </pattern>
        <linearGradient id="stageG-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--stage-a)"/><stop offset="1" stop-color="var(--stage-b)"/>
        </linearGradient>
        <radialGradient id="glow-${uid}" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="var(--accent)" stop-opacity=".55"/>
          <stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
        </radialGradient>
        ${geo.field ? `<clipPath id="${clipId}">${shapeSvg(geo.field, '')}</clipPath>` : ''}
        <filter id="soft-${uid}" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="6"/>
        </filter>
      </defs>`;

    const floorLayers = [];
    const standLayers = [];
    const labelLayers = [];
    geo.layers.forEach((l) => {
      const shapes = l.pieces || [l.shape];
      const cls = [
        'area', `area--${l.role}`,
        l.id ? `area--${window.TS_DATA.AREA_TONE[l.id] || 'cool'}` : '',
        l.id && hidden[l.id] ? 'is-closed' : '',
        l.id && seatArea === l.id ? 'is-seat' : ''
      ].join(' ');
      shapes.forEach((sh) => {
        floorLayers.push(shapeSvg(sh, cls, l.id ? `data-area="${l.id}"` : ''));
        if (!(l.id && hidden[l.id]) && (l.role === 'stand' || l.role === 'floor' || l.role === 'block')) {
          floorLayers.push(shapeSvg(sh, 'area-dots', `fill="url(#seats-${uid})"`));
        }
      });
      if (l.label && !(l.id && hidden[l.id])) {
        const rot = l.rot ? ` transform="rotate(${l.rot} ${l.pos[0]} ${l.pos[1]})"` : '';
        labelLayers.push(`<text class="area-label" x="${l.pos[0]}" y="${l.pos[1]}" text-anchor="middle" dominant-baseline="middle"${rot}>${l.label}</text>`);
      }
    });

    (geo.blocks || []).forEach((b) => {
      const shapes = b.pieces || [b.shape];
      const cls = [
        'area', 'area--block', `area--${window.TS_DATA.AREA_TONE[b.id] || 'hot'}`,
        hidden[b.id] ? 'is-closed' : '',
        seatArea === b.id ? 'is-seat' : ''
      ].join(' ');
      shapes.forEach((sh) => {
        standLayers.push(shapeSvg(sh, cls, `data-area="${b.id}" clip-path="url(#${clipId})"`));
        if (!hidden[b.id]) standLayers.push(shapeSvg(sh, 'area-dots', `fill="url(#seats-${uid})" clip-path="url(#${clipId})"`));
      });
      if (b.label && !hidden[b.id]) {
        labelLayers.push(`<text class="area-label area-label--block" x="${b.pos[0]}" y="${b.pos[1]}" text-anchor="middle" clip-path="url(#${clipId})">${b.label}</text>`);
      }
    });

    const sc = centerOf(geo.stage);
    const stageBottom = geo.stage.y + geo.stage.h;
    const stageFs = Math.max(11, Math.min(16, geo.stage.w / 12));
    const stageMarkup = `
      ${geo.house ? shapeSvg(geo.house, 'stage-house') : ''}
      ${shapeSvg(geo.stage, 'stage-pad', `style="fill:url(#stageG-${uid})"`)}
      <text class="stage-label" x="${geo.stage.x + 12}" y="${geo.stage.y + geo.stage.h - 8}" style="font-size:${stageFs}px">STAGE</text>
      ${geo.extras ? geo.extras.map((e) => shapeSvg(e, 'stage-extra')).join('') : ''}
    `;

    const fans = showCoverage ? items.filter((i) => i.on !== false).map((i) => fanMarkup(i, stageY, stageBottom)).join('') : '';

    const eq = items.map((item) => {
      const cls = [
        'eq', `eq--${LIGHT_KINDS[item.kind] ? 'light' : 'pa'}`, `eq--${item.kind}`,
        item.on === false ? 'is-off' : '',
        selected === item.id ? 'is-sel' : ''
      ].join(' ');
      return `<g class="${cls}" data-eq="${item.id}" transform="translate(${item.x},${item.y})">
        ${icon(item.kind)}
      </g>`;
    }).join('');

    const pin = (() => {
      if (!seatArea || !geo.anchors[seatArea]) return '';
      const a = geo.anchors[seatArea];
      return `<g class="seat-pin" transform="translate(${a.x},${a.y})">
        <circle class="seat-pin__glow" r="46" fill="url(#glow-${uid})"/>
        <circle class="seat-pin__dot" r="9"/>
        <text class="seat-pin__label" y="-20" text-anchor="middle">YOU</text>
        <line class="seat-pin__stem" x1="0" y1="-14" x2="0" y2="-6"/>
      </g>`;
    })();

    return `<svg class="floor" viewBox="0 0 ${VIEW.w} ${VIEW.h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${geo.venue ? geo.venue.name : ''} フロア図">
      ${defs}
      <g class="floor__room">${shapeSvg(geo.room || geo.field || geo.stage, 'room-outline')}</g>
      <g class="floor__areas">${floorLayers.join('')}</g>
      <g class="floor__blocks">${standLayers.join('')}</g>
      <g class="floor__stage">${stageMarkup}</g>
      <g class="floor__labels">${labelLayers.join('')}</g>
      <g class="floor__fans">${fans}</g>
      <g class="floor__eq">${eq}</g>
      ${pin}
    </svg>`;
  }

  return { build, render, icon, centerOf, shapeSvg, VIEW, LIGHT_KINDS };
})();
