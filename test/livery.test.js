import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import { decalValue } from '../src/edit.js';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const ok = new Ajv({ allErrors: true }).compile(json('schema/livery.schema.json'));

test('every livery in examples/liveries passes the schema and names art that exists', () =>
  readdirSync(new URL('../examples/liveries/', import.meta.url)).filter((f) => f.endsWith('.json')).forEach((f) => {
    const l = json(`examples/liveries/${f}`);
    assert.ok(ok(l), JSON.stringify(ok.errors));
    l.decals?.forEach((d) => assert.ok(existsSync(new URL(`../examples/liveries/${d.art}`, import.meta.url)), d.art));
  }));

test('a typed decal number is kept inside the schema, a height whole', () => {
  assert.deepEqual([100.5, 10, 9000].map((v) => decalValue('height_mm', v)), [101, 50, 2000]);
  assert.deepEqual([0.385, -1, 2].map((v) => decalValue('at', v)), [0.385, 0, 1]);
});
