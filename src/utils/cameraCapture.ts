/** The parts of an HTMLVideoElement that say whether a frame can be drawn. */
export interface VideoFrameState {
  readyState: number;
  videoWidth: number;
  videoHeight: number;
}

/** HTMLMediaElement.HAVE_CURRENT_DATA — a frame is decoded and drawable. */
const HAVE_CURRENT_DATA = 2;

/**
 * True once the camera has a real frame to draw. Before that the video reports
 * a 0x0 size, the canvas comes out 0x0, and toDataURL returns "data:,", which
 * used to be saved as a blank photo when the shutter was tapped too early.
 */
export const isVideoFrameReady = (video: VideoFrameState | null | undefined): boolean =>
  !!video &&
  video.readyState >= HAVE_CURRENT_DATA &&
  video.videoWidth > 0 &&
  video.videoHeight > 0;

/** A capture with no image data in it: what a 0x0 canvas encodes to. */
export const isBlankCapture = (dataUrl: string): boolean => {
  const comma = dataUrl.indexOf(",");
  if (comma === -1) return true;
  return dataUrl.length - comma - 1 < 32;
};
