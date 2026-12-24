import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteToken, videoPath } from '../src/core.js';
import { matchVideos } from '../lib/videos.js';
import { MELODY, CHORDS } from '../src/music.js';

test('video adresi kişiye özeldir ve daveti ele vermez', () => {
  const invites = [0, 1, 2, 3, 4].map((i) => inviteToken('a'.repeat(32), i));
  const paths = invites.map(videoPath);
  assert.equal(new Set(paths).size, 5);
  paths.forEach((p, i) => { assert.match(p, /^\/v\/[0-9a-f]{32}\.mp4$/); assert.ok(!p.includes(invites[i])); });
});

test('melodi ve akorlar aynı uzunluktadır', () => {
  assert.ok(MELODY.every(([n, l]) => n > 0 && l > 0));
  assert.equal(MELODY.reduce((t, [, l]) => t + l, 0), CHORDS.length * 4);
});

test('videolar isimle eşleşir, belirsizlikte durur', () => {
  const room = { names: ['Deniz Kaya', 'Ece Kaya', 'Mert Aydın', 'Can Demir', 'Ayşe Nur Çelik'], couples: [[0, 1]] };
  const plan = matchVideos(room, { Deniz: 'k', 'Ece': 's', 'Nur': 'g' });
  assert.deepEqual(plan.map((p) => [p.i, p.file]), [[0, 'k'], [1, 's'], [4, 'g']]);
  for (const bad of [{ 'Kaya': 'k' }, { Ali: 'a' }, { Deniz: 'k' }, { 'Ece': 's', Deniz: 'k' }, { Deniz: 'k', 'Ece': 'k' }, { 'Mert': 'a', 'Aydın': 'b' }, { '': 'a' }]) assert.throws(() => matchVideos(room, bad));
});
