import { arch, bodyTop, dash, doors, endH, grill, layout, lintel, sill, tyreDia, upper, windows, windowsLeft } from './derive.js';
import { CLEARANCE, CORNER } from './dims.js';
import LAMP from './headlight.svg?raw';

const NS = 'http://www.w3.org/2000/svg', SVG = 'image/svg+xml';
const BADGE_W = 0.5, BADGE_H = 260, BADGE_FONT = 170, BADGE_R = 40;
const BADGE_PAD = 60, BADGE_SPACING = 10, GLYPH = 0.72;  // text kept inside the badge: side padding, letter spacing at full size, glyph width per font size
const BADGE = '#2b3136', BADGE_INK = '#eef2f5', FONT = 'Arial, Helvetica, sans-serif';
const DISPLAY_H = 300, DISPLAY_MIN = 120, DISPLAY_GAP = 40, DISPLAY_PAD = 50;  // destination display in the windscreen: height aimed at, lowest one drawn, glass left around it, side padding of its text
const DISPLAY_FONT = 200, DISPLAY_FILL = 0.7, DISPLAY_SPACING = 10, DISPLAY_EDGE_W = 20;  // text size aimed at and its largest share of the display's height
const DISPLAY = '#14181b', DISPLAY_EDGE = 'darkgray', DISPLAY_INK = '#ffb000';
const DOOR_SILL = 40;  // door sill above the skirt
const FRAME = '#2b3136', FRAME_W = 45, FRAME_R = 30;  // around every pane of a door or window: colour, width, corner radius
const GLASS = '#6f8797';
const SCREEN_SIDE = 110, SCREEN_GAP = 180;  // windscreen: body left beside it, and at least this much between it and the badge
const LAMP_SIDE = 110, LAMP_GAP = 70;  // headlight: body left outside it, gap to the badge
const DECAL_GAP = 100, DECAL_END_GAP = 10;  // livery decals: room around one on a side, and on an end

const attr = (e, attrs) => (Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)), e);
const svg = (tag, attrs = {}, ...kids) => {
  const e = attr(document.createElementNS(NS, tag), attrs);
  e.append(...kids);
  return e;
};
const face = (w, h, ...kids) => ({ w, h, svg: svg('svg', { viewBox: `0 0 ${w} ${h}`, class: 'face' }, ...kids) });
const plain = (w, h, fill) => svg('rect', { x: 0, y: 0, width: w, height: h, fill });

/** A frame on a side face across a span, from y down to y1, with n panes of one fill side by side in it. */
const framed = (cls, { x0, x1 }, y, y1, n, fill) => {
  const h = y1 - y, pw = (x1 - x0 - (n + 1) * FRAME_W) / n;
  return svg(
    'g', { class: cls },
    svg('rect', { x: x0, y, width: x1 - x0, height: h, rx: FRAME_R, fill: FRAME }),
    ...Array.from({ length: n }, (_, i) =>
      svg('rect', { x: x0 + FRAME_W + i * (pw + FRAME_W), y: y + FRAME_W, width: pw, height: h - 2 * FRAME_W, rx: FRAME_R, fill })),
  );
};

/** A door on a side face, from y down to its sill at y1: a frame with one pane per leaf, glass or body colour. */
const door = (y, y1, fill) => (d) => framed('door', d, y, y1, d.leaves, d.glazed ? GLASS : fill);

/** A window on a side face, from y down to y1: one pane of glass in a frame like a door's. */
const pane = (y, y1) => (w) => framed('window', w, y, y1, 1, GLASS);

/** A door or window span as it lies on the mirrored right side of a box. */
const flip = (len) => (d) => ({ ...d, x0: len - d.x1, x1: len - d.x0 });

/** A copy of a livery drawing, fitted into a box of a map. */
const decal = (art, x, y, width, height) => attr(art.cloneNode(true), { class: 'decal', x, y, width, height });
/** Width over height of a drawing, from its viewBox. */
const ratio = (art) => (([, , w, h]) => w / h)(art.getAttribute('viewBox').split(/[\s,]+/).map(Number));

/**
 * Where a length of size fits in [lo, hi] as near want as it can, gap clear of the taken spans and
 * of both ends: its start, undefined when it fits nowhere.
 */
const nearest = (want, size, taken, [lo, hi], gap) =>
  [...taken, [-Infinity, lo], [hi, Infinity]].sort((a, b) => a[0] - b[0]).reduce(
    ({ runs, end }, [a, b]) => ({ runs: a - gap - (end + gap) >= size ? [...runs, [end + gap, a - gap]] : runs, end: Math.max(end, b) }),
    { runs: [], end: -Infinity },
  ).runs.map(([a, b]) => Math.min(Math.max(want, a), b - size)).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];

/**
 * The decals of one side of one section: each at the height given, centred between the skirt and
 * the windows, as near its place `at` along the section as the runs left free by the busy spans
 * and the decals before it allow. One that fits in no run is left out. x runs from the section's front.
 */
const place = (decals, len, busy, [lo, hi]) =>
  decals.reduce(({ out, taken }, { art, height_mm, at = 0.5 }) => {
    const h = Math.min(height_mm, hi - lo - 2 * DECAL_GAP), w = h * ratio(art);
    const x = nearest(at * len - w / 2, w, taken, [0, len], DECAL_GAP);
    return h <= 0 || x === undefined ? { out, taken } : { out: [...out, { art, x, w, h, mid: (lo + hi) / 2 }], taken: [...taken, [x, x + w]] };
  }, { out: [], taken: busy }).out;

/**
 * The decals of one end, each centred across a face w wide: the height given, scaled down to stay
 * inside the face and the band [lo, hi] of y, as near the y that want(height) gives as the decals
 * before it allow. One with no room left is left out.
 */
const stack = (decals, w, [lo, hi], want) =>
  decals.reduce(({ out, taken }, { art, height_mm }) => {
    const r = ratio(art), dh = Math.min(height_mm, hi - lo - 2 * DECAL_END_GAP, (w - 2 * DECAL_END_GAP) / r), dw = dh * r;
    const y = nearest(want(dh), dh, taken, [lo, hi], DECAL_END_GAP);
    return dh <= 0 || y === undefined ? { out, taken } : { out: [...out, decal(art, (w - dw) / 2, y, dw, dh)], taken: [...taken, [y, y + dh]] };
  }, { out: [], taken: [] }).out;

/**
 * Side face of one box: skirt to roof with rounded corners, the roof band down to roofTo, rows of
 * window panes, each its spans and the band [lo, hi] above ground they fill, on a surround where
 * one is painted, the doors, which reach up to the first row's top, and the livery's decals. No
 * wheel arch: the model cuts those out of the box, the map runs on under them.
 */
const side = (len, top, paint, roofTo, ds, rows, decals) => {
  const h = top - CLEARANCE, c = CORNER, hi = rows[0][1][1], y = Math.max(top - roofTo, c);
  const d = `M${c},${h} L${len - c},${h} Q${len},${h} ${len},${h - c} L${len},${c} Q${len},0 ${len - c},0 L${c},0 Q0,0 0,${c} L0,${h - c} Q0,${h} ${c},${h} Z`;
  return face(
    len, h,
    svg('path', { d, fill: paint.body }),
    ...(paint.roof ? [svg('path', { class: 'roof-band', d: `M0,${y} L0,${c} Q0,0 ${c},0 L${len - c},0 Q${len},0 ${len},${c} L${len},${y} Z`, fill: paint.roof })] : []),
    ...(paint.surround ? rows.map(([, [lo, up]]) => svg('rect', { class: 'surround', x: 0, y: top - up, width: len, height: up - lo, fill: paint.surround })) : []),
    ...rows.flatMap(([ws, [lo, up]]) => ws.map(pane(top - up, top - lo))),
    ...ds.map(door(top - hi, h - DOOR_SILL, paint.body)),
    ...decals.map(({ art, x, w, h: dh, mid }) => decal(art, x, top - mid - dh / 2, w, dh)),
  );
};

/** Font size at which a text stays inside a width: the full size, or smaller for a long text. track is the letter spacing per font size. */
const fit = (text, width, full, track) => Math.min(full, width / (text.length * (GLYPH + track)));

/** A text on a front map, centred on x, y. track is its letter spacing per font size. */
const label = (text, x, y, size, track, fill) =>
  svg('text', { x, y, fill, 'font-family': FONT, 'font-size': size, 'font-weight': 600, 'letter-spacing': size * track, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text);

/**
 * The destination display at the top of the windscreen's pane, which lies at x, y and is w by h:
 * a dark quad with an outline, the text centred in it and set smaller when it is long. Nothing
 * where the pane is too low for it.
 */
const display = (text, x, y, w, h) => {
  const dw = w - 2 * DISPLAY_GAP, dh = Math.min(DISPLAY_H, h - 2 * DISPLAY_GAP), track = DISPLAY_SPACING / DISPLAY_FONT;
  const size = Math.min(fit(text, dw - 2 * DISPLAY_PAD, DISPLAY_FONT, track), dh * DISPLAY_FILL);
  return dh < DISPLAY_MIN ? [] : [svg(
    'g', { class: 'display' },
    svg('rect', { x: x + DISPLAY_GAP, y: y + DISPLAY_GAP, width: dw, height: dh, fill: DISPLAY, stroke: DISPLAY_EDGE, 'stroke-width': DISPLAY_EDGE_W }),
    label(text, x + w / 2, y + DISPLAY_GAP + dh / 2, size, track, DISPLAY_INK),
  )];
};

let parsed;
/** The default headlight: the drawing in headlight.svg, the left one as the front map shows it. Parsed once, on first use. */
const headlight = () => (parsed ??= new DOMParser().parseFromString(LAMP, SVG).documentElement);

/**
 * Front face: body colour, the badge that stands in for the grille standing on the grill
 * line, a headlight on each side of it (a copy of the drawing fitted in, and the same mirrored;
 * the drawing itself stays untouched), and a windscreen from the lintel line down to the dash
 * line, stopping above the badge and left out where that leaves it no room. The lines are y on
 * the map. A long badge text is set smaller, its letter spacing with it, so it stays inside the
 * badge and clear of the headlights however long it is. A sign text is shown on a destination
 * display at the top of the windscreen, when there is one: on two decks the lower one, above the
 * driver. The upper lines [y, y1] hold an upper windscreen, kept clear of the badge the same way.
 * A livery paints the roof band down to roofTo, the surround beside the windscreens and the front
 * below them, and stands its decals on the badge.
 */
const front = (w, h, paint, roofTo, text, { lintel: y, grill: y1, dash: y2, upper: u }, light, sign, decals) => {
  const by = y1 - BADGE_H, cy = y1 - BADGE_H / 2, bx = (w * (1 - BADGE_W)) / 2, gap = by - SCREEN_GAP, ys = Math.min(y2, gap);
  const room = ([a, b]) => b - a > 2 * FRAME_W, screen = room([y, ys]);
  const name = text.toUpperCase(), track = BADGE_SPACING / BADGE_FONT;  // letter spacing per font size
  const size = fit(name, w * BADGE_W - 2 * BADGE_PAD, BADGE_FONT, track), edge = SCREEN_SIDE + FRAME_W;
  const left = attr(light.cloneNode(true), { class: 'headlight', x: LAMP_SIDE, y: by, width: bx - LAMP_GAP - LAMP_SIDE, height: BADGE_H });
  const screens = [...(u ? [[u[0], Math.min(u[1], gap)]] : []), [y, ys]].filter(room), below = screen ? ys : y;
  return face(
    w, h,
    plain(w, h, paint.body),
    ...roofBand(w, roofTo, paint),
    ...(paint.surround ? screens.map(([a, b]) => svg('rect', { class: 'surround', x: 0, y: a, width: w, height: b - a, fill: paint.surround })) : []),
    ...(paint.front ? [svg('rect', { class: 'front-paint', x: 0, y: below, width: w, height: h - below, fill: paint.front })] : []),
    ...screens.map(([a, b]) => framed('windscreen', { x0: SCREEN_SIDE, x1: w - SCREEN_SIDE }, a, b, 1, GLASS)),
    ...(screen && sign ? display(sign, edge, y + FRAME_W, w - 2 * edge, ys - y - 2 * FRAME_W) : []),
    left,
    svg('g', { class: 'headlight', transform: `translate(${w},0) scale(-1,1)` }, left.cloneNode(true)),
    svg('rect', { class: 'badge', x: bx, y: by, width: w * BADGE_W, height: BADGE_H, rx: BADGE_R, fill: BADGE }),
    label(name, w / 2, cy, size, track, BADGE_INK),
    ...stack(decals, w, [below, by], (dh) => by - DECAL_END_GAP - dh),
  );
};

/** The roof band of an end map, down to y. */
const roofBand = (w, y, paint) => (paint.roof && y > 0 ? [svg('rect', { class: 'roof-band', x: 0, y: 0, width: w, height: y, fill: paint.roof })] : []);

/**
 * The 2D maps projected onto the faces of the bus boxes, in mm and as seen from outside. These
 * are the single source for both the 3D face textures and the vector-map card, so the card shows
 * exactly what is projected: nothing that is separate geometry (wheels, bellows, roof pod), and
 * nothing the model cuts out of a box (wheel arches).
 * Side maps come one per section, front to rear; on the right side the front points right. The
 * hinted doors are on the right side only; the left side has a pane for each pane and each door
 * of the right side, in one run. On two decks both sides have such a run in the upper band too,
 * and the front an upper windscreen across it. The front map has a windscreen
 * up to the same line as those and down to the line band_below_windshield_mm gives, and the
 * badge with a headlight on each side standing on the line band_below_grill_mm gives. A
 * front_display text is shown on a destination display at the top of the windscreen, on two
 * decks the lower one.
 * A livery paints over base_color: the roof band above the topmost windows on all four sides, the
 * front below the windscreen, a surround behind the side windows, and decals.
 * @param {object} inp validated bus input
 * @param {object} [opts]
 * @param {object} [opts.livery] as schema/livery.schema.json, with each decal's art an SVG element
 *   with a viewBox in place of its path. Left untouched: the maps hold copies.
 * @param {SVGSVGElement} [opts.headlight] drawing of the left headlight as the front map shows
 *   it, with a viewBox; it is fitted beside the badge and mirrored for the right one. Left
 *   untouched: the map holds copies.
 * @returns {Record<'right'|'left'|'front'|'rear', {svg: SVGSVGElement, w: number, h: number}[]> & {paint: Record<'body'|'roof'|'front'|'pod', string>}}
 *   the maps, and the colours mkBus paints what no map covers
 */
export const faces = (inp, { headlight: light, livery } = {}) => {
  const top = bodyTop(inp), colors = livery?.colors ?? {}, fill = colors.body ?? inp.base_color.hex;
  const paint = { body: fill, roof: colors.roof, front: colors.front, surround: colors.window_surround };
  const on = (s) => (livery?.decals ?? []).filter((d) => d.on.includes(s));
  const radius = tyreDia(inp.tyre) / 2, { R } = arch(radius);
  const boxes = layout(inp), placed = doors(inp), glass = windows(inp), across = windowsLeft(inp), band = [sill(inp), lintel(inp)];
  const up = (mm) => top - CORNER - mm;  // mm above ground as y on an end map, which starts CORNER below the body top
  const w = inp.width_mm, h = endH(inp);
  const deck = upper(inp), high = (ws) => (deck ? [[ws, deck]] : []);
  const lines = { lintel: Math.max(up(band[1]), 0), grill: up(grill(inp)), dash: up(dash(inp)), upper: deck && [Math.max(up(deck[1]), 0), up(deck[0])] };
  const roofTo = deck?.[1] ?? band[1], roofY = up(roofTo);
  const decalsOn = (s, b, i, busy) =>
    place(on(s).filter((d) => i === 0 || d.every_section), b.len, [...busy, ...b.local.map((a) => [a - R, a + R])], [CLEARANCE, band[0]]);
  return {
    right: boxes.map((b, i) => {
      const f = flip(b.len);
      const decals = decalsOn('right', b, i, placed[i].map((d) => [d.x0, d.x1])).map((d) => ({ ...d, x: b.len - d.x - d.w }));
      return side(b.len, top, paint, roofTo, placed[i].map(f), [[glass[i].map(f), band], ...high(across[i].map(f))], decals);
    }),
    left: boxes.map((b, i) => side(b.len, top, paint, roofTo, [], [[across[i], band], ...high(across[i])], decalsOn('left', b, i, []))),
    front: [front(w, h, paint, roofY, inp.front?.badge_text ?? '', lines, light ?? headlight(), inp.front_display, on('front'))],
    rear: [face(w, h, plain(w, h, fill), ...roofBand(w, roofY, paint), ...stack(on('rear'), w, [0, h], (dh) => (h - dh) / 2))],
    paint: { body: fill, roof: colors.roof ?? fill, front: colors.front ?? fill, pod: colors.roof_equipment ?? colors.roof ?? fill },
  };
};
