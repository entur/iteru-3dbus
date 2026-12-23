import { computed, effect, signal } from '@preact/signals-core';
import { doorKey, doors, total } from './derive.js';
import { DOOR, DOOR_AT, FIELDS, GROUPS, SECTION, SUMS, axleLim, decalValue, get, shifted, spec, toJson, typed } from './edit.js';
import { VIEWS } from './views.js';

const FACES = { right: 'Right', left: 'Left', front: 'Front', rear: 'Rear' };  // sides of the bus boxes a face map exists for
const ZONE = { front_overhang: 'Front overhang', between_axles: 'Between axles', rear_overhang: 'Rear overhang' };
const BIAS = { front: 'to front', middle: 'centred', rear: 'to rear' }, LEAVES = { 1: '1 leaf', 2: '2 leaves' };
/** Display names of the schema's enum values, by the key that holds them. */
export const NAMES = { zone: ZONE, bias: BIAS, leaves: LEAVES };
const NOTE = 'Drawn from the input: body, wheel arches, wheels, bellows, roof pod, and the doors on the right side and the windows on both. The left side has no doors of its own, and the front and rear templates are not drawn yet.';
const NONE = '–', BLACK = '#000000';
const PAINTS = [['body', 'Body'], ['roof', 'Roof'], ['front', 'Front'], ['window_surround', 'Window band'], ['roof_equipment', 'Roof pods']];  // the colours of a livery
const LIMITS = 'Size limits', NORDIC = 'Nordic', FREE = 'Free';  // the limits switch in the input card's head
const ORIGINAL = 'Original XML', MEMORY = 'In memory JSON';  // the input card's bar
const TYPE = { int: 'number', text: 'text', bool: 'checkbox', color: 'color' };

const open = new Set(['Dimensions', 'Sections']);  // accordion groups that are open; survives edits and bus switches
let scope = null;  // disposers of the effects made while a scoped() call runs

const fmt = (n) => n.toLocaleString('en').replace(/,/g, '\u2009');
const show = (v) => [v].flat().map((x) => (typeof x === 'number' ? fmt(x) : String(x))).join(' + ') || NONE;
const cell = (c) => (c instanceof Node || typeof c === 'function' ? c : String(c));
const rows = (head, body) =>
  el('table', {}, ...(head ? [el('tr', {}, ...head.map((h) => el('th', {}, h)))] : []), ...body.map((r) => el('tr', {}, ...r.map((c) => el('td', r.length === 1 ? { colSpan: 2 } : {}, cell(c))))));
const card = (title, ...kids) => el('section', { className: 'card' }, el('h2', {}, title), ...kids);

/** Runs f as an effect that the enclosing scoped() call disposes. */
const bind = (f) => {
  const stop = effect(f);
  scope?.push(stop);
  return stop;
};
/** Runs f and returns its result with one function that disposes every effect f bound. */
const scoped = (f) => {
  const outer = scope, mine = [];
  scope = mine;
  try {
    return [f(), () => mine.splice(0).forEach((stop) => stop())];
  } finally {
    scope = outer;
  }
};
const live = (f) => {
  const t = document.createTextNode('');
  bind(() => (t.data = f()));
  return t;
};

/**
 * Tiny DOM builder: el('td', { className: 'ok' }, 'text', child). A function as a prop (other
 * than an on* handler) or as a child is bound: the prop, or a text node, follows the signals it reads.
 */
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.entries(props).forEach(([k, v]) => (typeof v === 'function' && !k.startsWith('on') ? bind(() => (e[k] = v())) : (e[k] = v)));
  e.append(...kids.map((k) => (typeof k === 'function' ? live(k) : k)));
  return e;
};

/**
 * Click handler for a link the app follows itself: a plain click runs `go` in place, and a click
 * with a modifier key or another button is left to the browser (a new tab or window).
 * @param {() => void} go what a plain click does
 * @returns {(e: MouseEvent) => void} the handler
 */
export const inPlace = (go) => (e) => e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.preventDefault(), go());

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The main figures of a bus on one line.
 * @param {object} inp bus input
 * @returns {string} e.g. '12.396 m · 2 axles · 2 doors'
 */
export const brief = (inp) =>
  [`${total(inp) / 1000} m`, plural(inp.sections.flatMap((s) => s.axles_mm).length, 'axle'), plural(doors(inp).flat().length, 'door')].join(' · ');

/**
 * Fills the header: the title with the link to the other route beside it, then a line of the
 * shown bus's main figures. A page takes the bus's place in the title and the line below it.
 * @param {?{id: string, inp: object}} cur the selected bus: its id and its input with the
 *   valid edits applied; null before any bus is opened
 * @param {?{title: string, sub: string}} page the page shown in place of the bus
 * @param {?{label: string, href: string, go: () => void}} other the link to the other route, null for none
 */
export const header = (cur, page, other) => {
  const title = page?.title ?? cur.id, link = document.getElementById('other');
  Object.assign(link, { hidden: !other, textContent: other?.label ?? '', onclick: other && inPlace(other.go) });
  other ? (link.href = other.href) : link.removeAttribute('href');
  document.getElementById('title').textContent = title;
  document.title = `${title} · 3dbus`;
  document.getElementById('sub').textContent = page?.sub ?? brief(cur.inp);
};

/**
 * Fills the camera-view bar: one button per named view of the 3D element.
 * @param {HTMLElement} bus the bus-3d element
 */
export const viewBar = (bus) => {
  const nav = document.getElementById('views');
  const mark = () => [...nav.children].forEach((b) => (b.ariaPressed = String(b.dataset.view === bus.view)));
  nav.replaceChildren(...Object.entries(VIEWS).map(([v, [label]]) => {
    const b = el('button', { onclick: () => (bus.go(v), mark()) }, label);
    b.dataset.view = v;
    return b;
  }));
  mark();
};

/** Copy of a face map sized to its share of the row; the map itself stays untouched. */
const shown = (f) => {
  const s = f.svg.cloneNode(true);
  s.style.flex = `${f.w} 1 0`;
  return s;
};

/**
 * The 2D vector map card: tab bar, the face maps of the open side and a caption, one tab per side
 * of the box. Sections run front to rear; on the right side the front points right.
 * @param {{value: ?object}} maps signal of the face maps to show, as vector.js faces() returns them
 * @returns {HTMLElement} the card, built once and kept across buses and edits
 */
export const mapCard = (maps) => {
  const face = signal('right'), fs = computed(() => maps.value?.[face.value] ?? []);
  const row = el('div', { className: () => `faces ${face.value}` });
  bind(() => row.replaceChildren(...(face.value === 'right' ? [...fs.value].reverse() : fs.value).map(shown)));
  const cap = el('figcaption', {}, () =>
    fs.value.length ? `${fs.value.map((f) => fmt(f.w)).join(' + ')} × ${fmt(fs.value[0].h)} mm` + (fs.value.length > 1 ? `, ${fs.value.length} boxes` : '') : '');
  const tab = ([k, label]) => el('button', { onclick: () => (face.value = k), ariaPressed: () => String(face.value === k) }, label);
  return card('2D vector map', el('div', { className: 'tabs' }, ...Object.entries(FACES).map(tab)), el('figure', {}, row, cap));
};

const key = (path) => path.join('.');
const unit = (f) => f.unit ?? (String(f.path?.at(-1)).endsWith('_mm') ? 'mm' : '');
const name = (f, id) => el(id ? 'label' : 'span', id ? { htmlFor: id } : {}, f.label, ...(unit(f) ? [el('small', {}, ` ${unit(f)}`)] : []));
/** At most one call per animation frame, with the latest argument. The enclosing scoped() call drops a pending one and any later. */
const framed = (f) => {
  let v, id = 0, off = false;
  scope?.push(() => ((off = true), cancelAnimationFrame(id)));
  return (x) => {
    v = x;
    off || (id ||= requestAnimationFrame(() => ((id = 0), f(v))));
  };
};

/** Id of the control of an editable row; a derived row has its own, apart from the value its edits land on. */
const fid = (f) => `f-${f.to ? 'of-' : ''}${key(f.to ?? f.path)}`;

/**
 * Control for one editable value: shows the draft, commits through on.set, marked while an edit of it has the draft invalid.
 * A derived row shows its value of the draft and commits to `f.to`, without that value's limits. Kind `enum` is a select
 * over the schema's values, showing the default while the value is absent.
 */
const input = (st, on, f, more = {}) => {
  const { kind } = f, path = f.to ?? f.path, k = key(path), sp = f.to ? {} : spec(path);
  const val = () => (f.to ? f.of(st.draft.value) : get(st.draft.value, path));
  const mark = { id: fid(f), ariaInvalid: () => String(st.marks.value.includes(k)), ...more }, base = { type: TYPE[kind], ...mark };
  if (kind === 'enum') {
    const opts = sp.enum.map((v) => el('option', { value: v }, NAMES[path.at(-1)]?.[v] ?? String(v)));
    const s = el('select', { ...mark, onchange: (e) => on.set(path, sp.enum.find((v) => String(v) === e.target.value)) }, ...opts);
    bind(() => (s.value = String(val() ?? sp.default ?? '')));  // after the options are in: a select only takes a value it holds
    return s;
  }
  if (kind === 'bool') return el('input', { ...base, checked: () => val() ?? sp.default ?? false, onchange: (e) => on.set(path, e.target.checked) });
  if (kind === 'color') {
    const pick = framed((v) => on.set(path, v));
    return el('span', { className: 'swatch' }, el('code', {}, () => val() ?? NONE), el('input', { ...base, value: () => val() ?? BLACK, oninput: (e) => pick(e.target.value) }));
  }
  return el('input', {
    ...base,
    ...(kind === 'int' ? { min: sp.minimum ?? '', max: sp.maximum ?? '', step: 1 } : {}),
    ...(f.hint ? { placeholder: () => (val() === '' ? '' : f.hint(st.draft.value) ?? '') } : {}),  // an empty value is not the default the hint shows
    value: () => val() ?? '',
    onchange: (e) => on.set(path, ((v) => (f.to ? shifted(st.draft.peek(), f, v) : v))(typed(f, e.target.value.trim()))),
  });
};

/** One full-width row: the axle inputs of section i with remove and add. Only the inputs are rebuilt, and only when the count changes. */
const axles = (st, on, f) => {
  const i = f.path[1];
  const step = (f, to) => (e) => (f(i), e.target.disabled && e.target[to].focus());  // a button that hits its limit hands focus to the other
  const path = ['sections', i, 'axles_mm'], lim = axleLim(i), sec = `section ${i + 1}`;
  const n = computed(() => get(st.draft.value, path)?.length ?? 0);
  const list = el('span', { className: 'list' });
  bind(() => {
    const [kids, stop] = scoped(() =>
      Array.from({ length: n.value }, (_, j) => input(st, on, { path: [...path, j], kind: 'int' }, { ariaLabel: `Section ${i + 1} axle ${j + 1}` })),
    );
    list.replaceChildren(...kids);
    return stop;
  });
  return el(
    'div', { className: 'axles' }, name(f), list,
    el('button', { type: 'button', ariaLabel: `Remove the last axle of ${sec}`, disabled: () => n.value <= lim.min, onclick: step(on.rm, 'nextSibling') }, '−'),
    el('button', { type: 'button', ariaLabel: `Add an axle to ${sec}`, disabled: () => n.value >= lim.max, onclick: step(on.add, 'previousSibling') }, '+'),
  );
};

/** One door of section i's list `key`. A hint: zone, bias and remove on a line, below it leaves, width, glazing and, between three axles, the gap. An absolute door: x and width, remove, and below leaves and glazing. */
const door = (st, on, i, j, rm, key) => {
  const at = ['sections', i, key, j], tag = `Section ${i + 1} door ${j + 1}`, rows = key === 'doors' ? DOOR_AT : DOOR;
  const ctl = (f) => input(st, on, { ...f, path: [...at, ...f.path], hint: f.hint && ((inp) => f.hint(get(inp, at) ?? {})) }, { ariaLabel: `${tag} ${f.label.toLowerCase()}` });
  const c = Object.fromEntries(rows.map((f) => [f.path[0], ctl(f)]));
  const gapless = () => get(st.draft.value, at)?.zone !== 'between_axles' || get(st.draft.value, ['sections', i, 'axles_mm']).length < 3;
  const x = (f) => el('span', {}, f, el('small', {}, ' mm')), rmBtn = el('button', { type: 'button', ariaLabel: `Remove ${tag.toLowerCase()}`, onclick: rm }, '−');
  return key === 'doors'
    ? el('div', { className: 'door' }, el('span', { className: 'n' }, String(j + 1)), x(c.x_mm), x(c.width_mm), rmBtn, el('span', { className: 'more' }, c.leaves, el('label', {}, c.glazed, ' glazed')))
    : el(
        'div', { className: 'door' },
        el('span', { className: 'n' }, String(j + 1)), c.zone, c.bias, rmBtn,
        el('span', { className: 'more' }, c.leaves, x(c.width_mm), el('label', {}, c.glazed, ' glazed'), el('label', { hidden: gapless }, 'gap ', c.axle_gap)),
      );
};

/** One full-width row: the doors of section i (its hints or its absolute doors, per the row's path), each with its remove, and add. Only the list is rebuilt, and only when the count changes. */
const doorList = (st, on, f) => {
  const i = f.path[1], key = f.path[2], path = ['sections', i, key], max = spec(path).maxItems, sec = `section ${i + 1}`;
  const n = computed(() => get(st.draft.value, path)?.length ?? 0);
  const list = el('div', { className: 'doors' });
  // a control that goes away or hits its limit hands focus on: add to the new door, remove to its neighbour or back to add
  const add = el('button', { type: 'button', ariaLabel: `Add a door to ${sec}`, disabled: () => n.value >= max, onclick: (e) => (on.addDoor(i), e.target.disabled && list.lastChild.querySelector('select, input').focus()) }, '+');
  const rm = (j) => () => (on.rmDoor(i, j), ((list.children[j] ?? list.lastChild)?.querySelector('button') ?? add).focus());
  bind(() => {
    const [kids, stop] = scoped(() => Array.from({ length: n.value }, (_, j) => door(st, on, i, j, rm(j), key)));
    list.replaceChildren(...kids);
    return stop;
  });
  return el('div', {}, el('div', { className: 'door-top' }, name(f), add), list);
};

/** The doors row of section i: the list its section carries now, rebuilt when the section changes from one list to the other. Focus in the old row goes to the new row's add. */
const doorSwitch = (st, on, f) => {
  const i = f.path[1], key = computed(() => doorKey(st.draft.value.sections[i])), box = el('div', {});
  bind(() => {
    const had = box.contains(document.activeElement);
    const [kid, stop] = scoped(() => doorList(st, on, { ...f, path: ['sections', i, key.value] }));
    box.replaceChildren(kid);
    had && kid.querySelector('.door-top button').focus();
    return stop;
  });
  return box;
};

const LISTS = { axles, doors: doorSwitch };
/** Read-only value: the label for an enum, the schema default when absent. */
const fixed = (inp, path) => {
  const v = get(inp, path) ?? spec(path).default;
  if (v === undefined) return NONE;
  return typeof v === 'boolean' ? (v ? 'yes' : 'no') : (NAMES[path[0]]?.[v] ?? String(v));
};

/** Label and value cell of one row: derived rows follow the valid input, editable ones the draft. */
const row = (st, on, f, at = (x) => x) => {
  if (f.of && !f.edit) return [name(f), () => show(f.of(at(st.ok.value)))];
  if (!f.edit) return [name(f), fixed(st.ok.peek(), f.path)];
  return LISTS[f.kind] ? [LISTS[f.kind](st, on, f)] : [name(f, fid(f)), input(st, on, f)];
};

/** Title row of a group: its name, then greyed the derived values that sum it up. */
const title = (st, g) =>
  el('summary', {}, g, ...SUMS.filter((f) => f.groups.includes(g)).map((f) => el('small', { className: 'sum' }, `${f.label} `, () => show(f.of(st.ok.value)), ` ${f.unit}`)));

const group = (st, on, g) =>
  g === 'Sections'
    ? st.ok.peek().sections.flatMap((_, i) => [
        el('h3', {}, `Section ${i + 1}`),
        rows(null, SECTION.filter((f) => (!f.trailer || i) && (f.kind !== 'doors' || f.path[0] === 'doors_hint')).map((f) => row(st, on, f.path ? { ...f, path: ['sections', i, ...f.path], hint: f.hint && (() => f.hint(st.ok.value, i)) } : f, (inp) => inp.sections[i]))),
      ])
    : [rows(null, FIELDS.filter((f) => f.group === g).map((f) => row(st, on, f)))];

/** The limits switch: Nordic, the limits count as errors, or Free, the schema alone; pressed as the signal says. */
const limits = (nordic) =>
  el('span', { className: 'limits', role: 'group', ariaLabel: LIMITS }, el('span', {}, LIMITS),
    ...[[true, NORDIC], [false, FREE]].map(([v, label]) => el('button', { type: 'button', onclick: () => (nordic.value = v), ariaPressed: () => String(nordic.value === v) }, label)));

/** One colour of the livery: the picker, and for a colour that can be left out a button doing so. Left out, the bus shows what the schema says. */
const paintRow = (st, on, [k, label]) => {
  const val = () => st.profile.value?.colors[k], id = `f-livery-${k}`;
  const pick = framed((v) => on.set(['colors', k], v));
  return el('tr', {}, el('td', {}, el('label', { htmlFor: id }, label)), el('td', {},
    el('span', { className: 'swatch' },
      el('code', {}, () => val() ?? NONE),
      el('input', { id, type: 'color', value: () => val() ?? BLACK, oninput: (e) => pick(e.target.value) }),
      ...(k === 'body' ? [] : [el('button', { type: 'button', ariaLabel: `Leave out the ${label.toLowerCase()} colour`, disabled: () => !val(), onclick: () => on.set(['colors', k], undefined) }, '−')]))));
};

/** A number of a decal, kept inside the schema's limits; an emptied control keeps the value before it. */
const decalNumber = (st, on, j, k, label, [min, max, step, preset], tag) => {
  const val = () => st.profile.value?.decals?.[j]?.[k] ?? preset;
  return el('label', {}, `${label} `, el('input', {
    type: 'number', min, max, step, ariaLabel: `${tag} ${label.toLowerCase()}`, value: () => val() ?? '',
    onchange: (e) => {
      if (e.target.value.trim() === '') return (e.target.value = val());
      const v = decalValue(k, Number(e.target.value));
      e.target.value = v;  // also when the profile already holds v, and nothing redraws
      on.set(['decals', j, k], v);
    },
  }));
};

/** Decal j of the livery: its art and remove, then height and place, then the sides it is on. */
const decalBlock = (st, on, j, art) => {
  const tag = `Decal ${j + 1}`, val = () => st.profile.value?.decals?.[j];
  const pick = el('select', { ariaLabel: `${tag} art`, onchange: (e) => on.set(['decals', j, 'art'], e.target.value) }, ...art.map((a) => el('option', { value: a }, a.replace(/\.svg$/, ''))));
  bind(() => (pick.value = val()?.art ?? ''));
  const check = (label, checked, onchange) => el('label', {}, el('input', { type: 'checkbox', ariaLabel: `${tag} ${label}`, checked, onchange }), ` ${label}`);
  const side = ([k, label]) => check(label.toLowerCase(), () => !!val()?.on.includes(k), (e) => {
    const next = Object.keys(FACES).filter((s) => (s === k ? e.target.checked : val().on.includes(s)));
    next.length ? on.set(['decals', j, 'on'], next) : (e.target.checked = true);  // a decal is on at least one side
  });
  return el('div', { className: 'door' },
    el('span', { className: 'n' }, String(j + 1)), pick,
    el('button', { type: 'button', ariaLabel: `Remove ${tag.toLowerCase()}`, onclick: () => on.rm(j) }, '−'),
    el('span', { className: 'more' },
      decalNumber(st, on, j, 'height_mm', 'height mm', [50, 2000, 10], tag),
      decalNumber(st, on, j, 'at', 'at 0–1', [0, 1, 0.05, 0.5], tag)),
    el('span', { className: 'more' }, ...Object.entries(FACES).map(side),
      check('each section', () => !!val()?.every_section, (e) => on.set(['decals', j, 'every_section'], e.target.checked))));
};

/**
 * The livery card: the choice of livery, and for a chosen one its colours and decals, editable,
 * with Reset and a download of the profile as edited.
 * @param {{key: {value: string}, profile: {value: ?object}, dirty: {value: boolean}}} st signals: the
 *   chosen key, empty for none, its profile with the edits, and whether it has any
 * @param {Record<string, {name: string}>} profiles the liveries by key
 * @param {string[]} art the paths a decal can name
 * @param {{pick: (key: string) => void, set: (path: (string|number)[], v: unknown) => void, add: () => void,
 *   rm: (j: number) => void, reset: () => void}} on edit callbacks
 * @returns {HTMLElement} the card, built once and kept across buses
 */
export const liveryCard = (st, profiles, art, on) => {
  const pick = el('select', { id: 'livery', ariaLabel: 'Livery', onchange: (e) => on.pick(e.target.value) },
    ...[['', { name: NONE }], ...Object.entries(profiles)].map(([k, l]) => el('option', { value: k }, l.name)));
  bind(() => (pick.value = st.key.value));
  const list = el('div', { className: 'doors' });
  const count = computed(() => (st.profile.value ? (st.profile.value.decals?.length ?? 0) : 0));
  bind(() => {
    const [kids, stop] = scoped(() => Array.from({ length: count.value }, (_, j) => decalBlock(st, on, j, art)));
    list.replaceChildren(...kids);
    return stop;
  });
  const file = el('a', {}, 'Livery JSON');
  bind(() => {
    if (!st.profile.value) return;
    const url = URL.createObjectURL(new Blob([toJson(st.profile.value)], { type: 'application/json' }));
    Object.assign(file, { href: url, download: `${st.key.value}.json`, title: 'Download the livery as edited, for examples/liveries/' });
    return () => URL.revokeObjectURL(url);
  });
  return el('section', { className: 'card livery' },
    el('div', { className: 'head' }, el('h2', {}, 'Livery'), pick, el('button', { type: 'button', hidden: () => !st.dirty.value, onclick: on.reset }, 'Reset')),
    el('div', { hidden: () => !st.profile.value },
      el('details', {}, el('summary', {}, 'Colours'), el('table', {}, ...PAINTS.map((p) => paintRow(st, on, p))),
        el('p', { className: 'note' }, 'Body replaces the base colour of the bus.')),
      el('details', {}, el('summary', {}, 'Decals'),
        el('div', { className: 'door-top' }, el('span', {}, 'Decals'), el('button', { type: 'button', ariaLabel: 'Add a decal', onclick: on.add }, '+')),
        list),
      el('footer', { className: 'bar' }, file)));
};

/**
 * The input card's bar, built once: the file as loaded, and the input as drawn, as JSON. Each
 * input card takes it; the host sets the links' targets.
 * @returns {[HTMLElement, HTMLAnchorElement, HTMLAnchorElement]} the bar and its two links
 */
export const fileBar = () => {
  const xml = el('a', { target: '_blank', rel: 'noopener' }, ORIGINAL), json = el('a', {}, MEMORY);
  return [el('footer', { className: 'bar' }, xml, json), xml, json];
};

/**
 * Builds the input card: one accordion group per part of the schema, every value in it, the
 * drawn ones editable, and the file bar at its lower edge. Built once per selected bus; the controls then follow the signals.
 * @param {{draft: object, ok: object, marks: object, dirty: object, nordic: object}} st signals: the edited
 *   input, its last valid state, the keys of the edits made since it was last valid, whether
 *   the draft differs from the source, and whether the Nordic limits count as errors (the switch in the card's head)
 * @param {{set: (path: (string|number)[], v: unknown) => void, add: (i: number) => void,
 *   rm: (i: number) => void, addDoor: (i: number) => void, rmDoor: (i: number, j: number) => void,
 *   reset: () => void}} on edit callbacks: a value, an axle more or less on section i, a door
 *   more on it or its door j less, drop all edits
 * @param {HTMLElement} bar the bar of `fileBar`, moved here from the card before
 * @returns {[HTMLElement, () => void]} the card and the function that disposes its effects
 */
export const form = (st, on, bar) =>
  scoped(() =>
    el(
      'section', { className: 'card input' },
      el('div', { className: 'head' }, el('h2', {}, 'Input'), limits(st.nordic), el('button', { type: 'button', hidden: () => !st.dirty.value, onclick: on.reset }, 'Reset')),
      ...GROUPS.map((g) =>
        el('details', { open: open.has(g), ontoggle: (e) => (e.target.open ? open.add(g) : open.delete(g)) }, title(st, g), ...group(st, on, g)),
      ),
      el('p', { className: 'note' }, NOTE),
      bar,
    ),
  );
