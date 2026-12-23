import { useEffect } from 'react'
import { create } from 'zustand'
import { useStore } from '../store'
import { expectedPosition, inRoom, onRoomMessage, sendRoom, useRoom, videoUrl } from './room'

/*
 * Watch-party playback sync. The server stamps every play/pause/seek with its clock;
 * each client computes where the film should be *now* (corrected for clock offset) and
 * steers the local <video>: big gaps are seeked, small drift is absorbed by nudging the
 * playback rate so nobody sees a jump.
 */

export const player = { el: null as HTMLVideoElement | null, version: 0 }

export const usePlayerUi = create<{ needsGesture: boolean; time: number; duration: number }>(() => ({
  needsGesture: false,
  time: 0,
  duration: 0,
}))

const SEEK_THRESHOLD = 0.5
const NUDGE_THRESHOLD = 0.08

function apply() {
  const el = player.el
  const pb = useRoom.getState().playback
  if (!el || !pb || el.readyState < 1) return
  const target = Math.min(expectedPosition(pb), el.duration || Infinity)
  const diff = target - el.currentTime
  if (Math.abs(diff) > SEEK_THRESHOLD) {
    el.currentTime = target
    el.playbackRate = 1
  } else if (pb.playing && Math.abs(diff) > NUDGE_THRESHOLD) {
    el.playbackRate = 1 + Math.max(-0.06, Math.min(0.06, diff * 0.5))
  } else el.playbackRate = 1
  if (pb.playing && el.paused) {
    el.play().then(
      () => usePlayerUi.setState({ needsGesture: false }),
      () => usePlayerUi.setState({ needsGesture: true }), // autoplay blocked until the viewer taps
    )
  } else if (!pb.playing && !el.paused) el.pause()
  if (useStore.getState().cinemaPlaying !== pb.playing) useStore.setState({ cinemaPlaying: pb.playing })
}

/** User intent: play/pause. Shared in a room, local otherwise. */
export function togglePlay() {
  const el = player.el
  if (inRoom()) {
    const pb = useRoom.getState().playback
    const playing = !(pb?.playing ?? false)
    sendRoom({ type: 'playback', playing, position: el?.currentTime ?? 0 })
    if (playing) el?.play().catch(() => usePlayerUi.setState({ needsGesture: true }))
    return
  }
  useStore.setState({ cinemaPlaying: !useStore.getState().cinemaPlaying })
}

export function seek(t: number) {
  const el = player.el
  if (!el) return
  if (inRoom()) sendRoom({ type: 'playback', playing: useRoom.getState().playback?.playing ?? false, position: t })
  else el.currentTime = t
}

/** Tap-to-sync for browsers that block autoplay with sound. */
export function unlock() {
  player.el?.play().then(() => {
    usePlayerUi.setState({ needsGesture: false })
    apply()
  }, () => {})
}

/** Mount once while the cinema is open. */
export function usePlaybackSync() {
  const status = useRoom((s) => s.status)
  const video = useRoom((s) => s.video)
  const mediaKey = useRoom((s) => s.mediaKey)

  // the room's shared file becomes the screen's source
  useEffect(() => {
    if (status !== 'online') return
    const url = videoUrl()
    if (url && useStore.getState().cinemaVideo !== url) useStore.setState({ cinemaVideo: url })
  }, [status, video?.version, mediaKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const off = onRoomMessage((m) => {
      if (m.type === 'playback' || m.type === 'hello') apply()
    })
    let stalledSince = 0
    let heldForBuffer = false
    const timer = window.setInterval(() => {
      const el = player.el
      if (el) usePlayerUi.setState({ time: el.currentTime, duration: Number.isFinite(el.duration) ? el.duration : 0 })
      if (!inRoom() || !el) return
      apply()
      // loading sync: if this viewer stalls for >1.5 s, hold everyone, resume together
      const pb = useRoom.getState().playback
      if (pb?.playing && el.readyState < 3) {
        stalledSince ||= performance.now()
        if (performance.now() - stalledSince > 1500 && !heldForBuffer) {
          heldForBuffer = true
          sendRoom({ type: 'playback', playing: false, position: el.currentTime })
        }
      } else {
        stalledSince = 0
        if (heldForBuffer && el.readyState >= 3) {
          heldForBuffer = false
          sendRoom({ type: 'playback', playing: true, position: el.currentTime })
        }
      }
    }, 500)
    return () => {
      off()
      clearInterval(timer)
    }
  }, [])
}
