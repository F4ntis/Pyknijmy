// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { imageUrls } from '../src/games/wiedza/popsauce';

it('przyjmuje zapisane adresy z obu domen Wikimedia, a obcych nie', async () => {
  const saved = {
    Sun: ['https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Sun.jpg/330px-Sun.jpg?utm=1', 1],
    Dog: ['https://upload.wikimedia.org/wikipedia/commons/a/ab/Dog.jpg', 1],
    Evil: ['https://evil.example/x.jpg', 1],
  };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(saved))));
  expect(await imageUrls('wp:Sun')).toEqual([saved.Sun[0]]);
  expect(await imageUrls('wp:Dog')).toEqual([saved.Dog[0]]);
  expect(await imageUrls('wp:Evil', true)).toEqual([]);
  vi.unstubAllGlobals();
});
