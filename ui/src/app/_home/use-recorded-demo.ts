/** Keep the poster in place until playback is requested and expose a recoverable failure. */
'use client';
import { useRef, useState } from 'react';

/** Native controls remain usable on a canceled start, and retry retains keyboard focus. */
type PlaybackState = 'ready' | 'playing' | 'failed' | 'retrying' | 'recovered';

/** Each media state has a short announcement independent of native playback controls. */
export const VIDEO_MESSAGES: Record<PlaybackState, string> = {
  ready: '',
  playing: '',
  failed: 'The video couldn’t load. Try again or explore the interactive walkthrough below.',
  retrying: 'Reloading video…',
  recovered: 'Video reloaded. Use the controls to play it.',
};

/** A media error, retry or unmount invalidates a pending play request. */
function usePlayback() {
  const attach = useRef<HTMLVideoElement>(null);
  const pending = useRef<Promise<void> | null>(null);
  const [state, setState] = useState<PlaybackState>('ready');
  const change = (next: PlaybackState) => {
    pending.current = null;
    setState(next);
  };
  return { attach, pending, state, change };
}

/** One recording owns both its media element and its pending request. */
type Playback = ReturnType<typeof usePlayback>;

/** A late response must not move focus away from someone who continued down the page. */
function focusControls(video: HTMLVideoElement) {
  if (document.activeElement === document.body) video.focus({ preventScroll: true });
}

/** Ignore completion after retry, a media error or unmount. */
function start(player: Playback) {
  const { attach, pending, change } = player;
  const video = attach.current;
  if (!video || pending.current) return;
  change('playing');
  const request = video.play();
  pending.current = request;
  followPlayback(player, video, request);
}

/** Pausing while the first frame loads interrupts play without making the media unavailable. */
function canceled(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** Keep a rejected promise from an earlier attempt from replacing the latest announcement. */
function followPlayback(player: Playback, video: HTMLVideoElement, request: Promise<void>) {
  const { attach, pending, change } = player;
  const current = () => pending.current === request && attach.current === video;
  void request.then(
    () => current() && focusControls(video),
    (error) => current() && !canceled(error) && change('failed'),
  );
}

/** Loading metadata before retry allows a deferred recording to signal that it is playable. */
function reload({ attach, change }: Playback) {
  const video = attach.current;
  if (!video) return;
  change('retrying');
  video.preload = 'metadata';
  video.load();
}

/** Leave pause, replay and full screen to the native controls after the first activation. */
export function useRecordedDemo() {
  const player = usePlayback();
  const { attach, state, change } = player;
  const loaded = () => state === 'retrying' && change('recovered');
  const failed = () => change('failed');
  const resumed = () => state !== 'playing' && change('playing');
  const play = () => start(player);
  const retry = () => reload(player);
  return { attach, state, loaded, failed, resumed, play, retry };
}
