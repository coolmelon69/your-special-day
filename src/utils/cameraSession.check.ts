/**
 * Critical #14: the camera can stay on after leaving the camera screen.
 * Written BEFORE the fix.
 *
 *   node src/utils/cameraSession.check.ts
 *
 * Two ways it stayed on:
 *  - CameraPage: leave before the permission prompt / getUserMedia resolves.
 *    The cleanup ran while `stream` was still null, then the stream arrived
 *    and nobody ever stopped it. (React's dev double-mount hits this too.)
 *  - PhotoCaptureModal: its cleanup called a `stopCamera` that closed over
 *    the `stream` state from the render the effect ran in, which was null,
 *    so closing the modal never stopped the tracks.
 *
 * Both now go through openCamera(), which owns the stream itself and stops
 * it whenever it arrives after stop() was called.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openCamera } from "./cameraSession.ts";

let passed = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

type FakeTrack = { stopped: boolean; stop: () => void };
const fakeStream = () => {
  const tracks: FakeTrack[] = [0, 1].map(() => {
    const t: FakeTrack = { stopped: false, stop: () => { t.stopped = true; } };
    return t;
  });
  return { tracks, stream: { getTracks: () => tracks } as unknown as MediaStream };
};

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

await test("a stream that arrives is attached and stays on", async () => {
  const { tracks, stream } = fakeStream();
  const attached: (MediaStream | null)[] = [];
  const cam = openCamera(() => Promise.resolve(stream), (s) => attached.push(s));
  assert.equal(await cam.ready, stream);
  assert.deepEqual(attached, [stream]);
  assert.ok(tracks.every((t) => !t.stopped));
});

await test("stop() after it arrives turns every track off and detaches", async () => {
  const { tracks, stream } = fakeStream();
  const attached: (MediaStream | null)[] = [];
  const cam = openCamera(() => Promise.resolve(stream), (s) => attached.push(s));
  await cam.ready;
  cam.stop();
  assert.ok(tracks.every((t) => t.stopped));
  assert.deepEqual(attached, [stream, null]);
});

await test("leaving before the camera starts still turns it off when it arrives", async () => {
  const { tracks, stream } = fakeStream();
  const pending = deferred<MediaStream>();
  const attached: (MediaStream | null)[] = [];
  const cam = openCamera(() => pending.promise, (s) => attached.push(s));
  cam.stop(); // user left the screen while the permission prompt was up
  pending.resolve(stream);
  assert.equal(await cam.ready, null);
  assert.ok(tracks.every((t) => t.stopped), "the late stream must be stopped, not left running");
  assert.ok(!attached.includes(stream), "and never shown in a video element that's gone");
});

await test("stop() is safe to call twice", async () => {
  const { stream } = fakeStream();
  const cam = openCamera(() => Promise.resolve(stream), () => {});
  await cam.ready;
  cam.stop();
  cam.stop();
});

await test("a refused camera reports the error and leaves nothing running", async () => {
  const errors: unknown[] = [];
  const cam = openCamera(() => Promise.reject(new Error("NotAllowedError")), () => {}, (e) => errors.push(e));
  assert.equal(await cam.ready, null);
  assert.equal(errors.length, 1);
});

await test("an error after stop() is not reported (the screen is gone)", async () => {
  const pending = deferred<MediaStream>();
  const errors: unknown[] = [];
  const cam = openCamera(() => pending.promise, () => {}, (e) => errors.push(e));
  cam.stop();
  pending.reject(new Error("AbortError"));
  await cam.ready;
  assert.equal(errors.length, 0);
});

// --- both camera screens use it -------------------------------------------------

const page = readFileSync("src/pages/CameraPage.tsx", "utf8");
const modal = readFileSync("src/components/PhotoCaptureModal.tsx", "utf8");

await test("CameraPage opens the camera through openCamera and stops it on leave", () => {
  assert.match(page, /openCamera\(/);
  assert.match(page, /return \(\) => \{[^}]*\.stop\(\)/s);
  assert.doesNotMatch(page, /let stream: MediaStream \| null = null/);
});

await test("PhotoCaptureModal no longer stops a stale stream from state", () => {
  assert.match(modal, /openCamera\(/);
  assert.doesNotMatch(modal, /useState<MediaStream \| null>/);
});

console.log(`\n${passed} passed`);
