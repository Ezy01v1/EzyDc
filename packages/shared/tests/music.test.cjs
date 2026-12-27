const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseMusicLink } = require('../dist');
test('music links: YouTube and Spotify forms are recognised, everything else is refused', () => {
  const yt = { source: 'youtube', ref: 'dQw4w9WgXcQ' };
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtu.be/dQw4w9WgXcQ?si=x', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ']) assert.deepEqual(parseMusicLink(u), yt, u);
  assert.deepEqual(parseMusicLink('https://open.spotify.com/intl-es/track/4uLU6hMCjMI75M1A2tKUQC?si=1'), { source: 'spotify', ref: 'track/4uLU6hMCjMI75M1A2tKUQC' });
  for (const u of ['hola', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=corto', 'javascript:alert(1)', 'https://open.spotify.com/track/../../x', 'https://example.com']) assert.equal(parseMusicLink(u), null, u);
});
