/**
 * One camera stream, owned in one place, that always turns off.
 *
 * The camera screens used to keep the stream in a local variable or in React
 * state and stop it in an effect cleanup. That missed two cases: leaving the
 * screen before getUserMedia resolved (the cleanup saw no stream yet, then the
 * stream arrived and ran forever), and a cleanup that read a stale `stream`
 * from state (null), so closing the photo modal never stopped the tracks.
 *
 * openCamera() starts the request and returns a handle. stop() turns off the
 * stream if it's running, and if it hasn't arrived yet, turns it off the
 * moment it does. Client-free, so cameraSession.check.ts runs under node.
 */

export type CameraHandle = {
  /** Resolves to the live stream, or null if it failed or was stopped first. */
  ready: Promise<MediaStream | null>;
  /** Turn the camera off now, or as soon as it arrives. Safe to call twice. */
  stop: () => void;
};

const stopTracks = (stream: MediaStream) => {
  stream.getTracks().forEach((track) => track.stop());
};

export const openCamera = (
  request: () => Promise<MediaStream>,
  attach: (stream: MediaStream | null) => void,
  onError?: (error: unknown) => void,
): CameraHandle => {
  let stopped = false;
  let stream: MediaStream | null = null;

  const ready = (async (): Promise<MediaStream | null> => {
    try {
      const incoming = await request();
      if (stopped) {
        stopTracks(incoming);
        return null;
      }
      stream = incoming;
      attach(incoming);
      return incoming;
    } catch (error) {
      if (!stopped) onError?.(error);
      return null;
    }
  })();

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (stream) {
      stopTracks(stream);
      stream = null;
      attach(null);
    }
  };

  return { ready, stop };
};

/** The back camera, as both camera screens ask for it. */
export const requestBackCamera = (): Promise<MediaStream> =>
  navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
