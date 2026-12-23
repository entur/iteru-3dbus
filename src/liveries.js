// The app's liveries: every examples/liveries/*.json as written, and its art read and parsed for faces().
const files = import.meta.glob('../examples/liveries/*.json', { eager: true, import: 'default' });
const drawings = Object.fromEntries(Object.entries(import.meta.glob('../examples/liveries/**/*.svg', { eager: true, query: '?raw', import: 'default' }))
  .map(([p, svg]) => [p.replace('../examples/liveries/', ''), svg]));
const parsed = {};
const art = (path) => (parsed[path] ??= new DOMParser().parseFromString(drawings[path], 'image/svg+xml').documentElement);

/** The profiles by the name of their file, as schema/livery.schema.json has them: art is a path. */
export const profiles = Object.fromEntries(Object.entries(files).map(([p, l]) => [p.match(/([^/]+)\.json$/)[1], l]));
/** The paths a decal's art can name. */
export const ART = Object.keys(drawings).sort();
/**
 * A profile as faces() takes it: each decal's art path replaced by its SVG element.
 * @param {object} [profile] a livery profile
 * @returns {object | undefined} the livery, undefined without a profile
 */
export const resolve = (profile) => profile && { ...profile, decals: (profile.decals ?? []).map((d) => ({ ...d, art: art(d.art) })) };
