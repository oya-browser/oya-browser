/** The recorded demo remains optional, accessible and recoverable without taking keyboard focus. */
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecordedDemo } from '@/app/_home/recorded-demo';

afterEach(cleanup);

it('defers the muted recording until requested and keeps its walkthrough available', () => {
  const { container } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  expect(video.getAttribute('src')).toBe('/prior-auth.mp4');
  expect(video.getAttribute('poster')).toBe('/prior-auth-poster.webp');
  expect(video.getAttribute('preload')).toBe('none');
  expect(video.controls).toBe(false);
  expect(video.hasAttribute('playsinline')).toBe(true);
  expect(video.autoplay).toBe(false);
  expect(video.muted).toBe(true);
  expect(video.loop).toBe(true);
  expect([video.width, video.height]).toEqual([1280, 860]);
  expect(screen.queryByText('Recorded demonstration · Synthetic data · No audio')).toBeNull();
  expect(screen.queryByText('See a prior authorization in action.')).toBeNull();
  expect(screen.queryByText('Watch a 35-second recording of a workflow in a mock payer portal.')).toBeNull();
  expect(screen.getByRole('region', { name: 'Product demo video' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Download video' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Explore walkthrough' }).getAttribute('href')).toBe('#workflows');
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  const media = readFileSync('public/prior-auth.mp4');
  expect(media.subarray(4, 8).toString()).toBe('ftyp');
});

it('announces errors and retries the same media while retaining focus through recovery and repeated failure', async () => {
  const user = userEvent.setup();
  const { container } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  const load = vi.spyOn(video, 'load').mockImplementation(() => {});
  fireEvent.error(video);
  expect(screen.getByRole('status').textContent).toContain('The video couldn’t load.');
  const retry = screen.getByRole('button', { name: 'Try again' });
  retry.focus();
  await user.keyboard('{Enter}');
  expect(load).toHaveBeenCalledOnce();
  expect(video.preload).toBe('metadata');
  expect(document.activeElement).toBe(retry);
  expect(screen.getByRole('status').textContent).toBe('Reloading video…');
  fireEvent.loadedMetadata(video);
  expect(screen.getByRole('status').textContent).toBe('Video reloaded. Use the controls to play it.');
  expect(document.activeElement).toBe(retry);
  fireEvent.error(video);
  expect(screen.getByRole('status').textContent).toContain('The video couldn’t load.');
  expect(screen.getByRole('link', { name: 'Explore walkthrough' }).getAttribute('href')).toBe('#workflows');
});

it('plays on keyboard activation and hands focus to native controls', async () => {
  const user = userEvent.setup();
  const { container } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  const play = vi.spyOn(video, 'play').mockResolvedValue(undefined);
  screen.getByRole('button', { name: 'Play recorded demo' }).focus();
  await user.keyboard('{Enter}');
  expect(play).toHaveBeenCalledOnce();
  expect(video.controls).toBe(true);
  expect(document.activeElement).toBe(video);
  expect(screen.queryByRole('button', { name: 'Play recorded demo' })).toBeNull();
});

it('offers retry and a walkthrough when starting playback is denied', async () => {
  const { container } = render(<RecordedDemo />);
  vi.spyOn(container.querySelector('video')!, 'play').mockRejectedValue(new Error('Playback blocked'));
  await userEvent.click(screen.getByRole('button', { name: 'Play recorded demo' }));
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Explore walkthrough' })).toBeTruthy();
});

it('ignores the old play failure after a successful retry', async () => {
  const { container } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  const request = Promise.withResolvers<void>();
  vi.spyOn(video, 'play').mockReturnValue(request.promise);
  vi.spyOn(video, 'load').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Play recorded demo' }));
  fireEvent.error(video);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  fireEvent.loadedMetadata(video);
  await act(async () => request.reject(new Error('Stale request')));
  expect(screen.getByRole('status').textContent).toContain('Video reloaded');
});

it('does not move focus after leaving during playback startup', async () => {
  const { container, unmount } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  const request = Promise.withResolvers<void>();
  vi.spyOn(video, 'play').mockReturnValue(request.promise);
  const focus = vi.spyOn(video, 'focus');
  fireEvent.click(screen.getByRole('button', { name: 'Play recorded demo' }));
  unmount();
  await act(async () => request.resolve());
  expect(focus).not.toHaveBeenCalled();
});

it('keeps native controls available when a pause interrupts the first play request', async () => {
  const { container } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  const request = Promise.withResolvers<void>();
  vi.spyOn(video, 'play').mockReturnValue(request.promise);
  fireEvent.click(screen.getByRole('button', { name: 'Play recorded demo' }));
  await act(async () => request.reject(new DOMException('Paused', 'AbortError')));
  expect(video.controls).toBe(true);
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.playing(video);
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it('clears an earlier error when the native controls resume playback', () => {
  const { container } = render(<RecordedDemo />);
  const video = container.querySelector('video')!;
  fireEvent.error(video);
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  fireEvent.playing(video);
  expect(screen.queryByRole('status')).toBeNull();
  expect(video.controls).toBe(true);
});
