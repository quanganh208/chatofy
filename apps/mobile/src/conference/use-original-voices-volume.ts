/**
 * Plays the other people's own voices at the reader's "Original voices" volume — web
 * sets each remote tile's `<video>` volume; here it is react-native-webrtc's per-track
 * gain on each remote audio track. The translated voice is played by the call's own
 * sink and is not touched, so lowering this makes the translation easier to hear.
 *
 * A track is set once per volume (`applyTrackVolume`): the peer map changes with every
 * caption frame, and none of those should cost a native call.
 */

import { useEffect, useRef } from 'react';
import { applyTrackVolume, type VolumeTrack } from './call-preferences';
import type { PeerState } from './use-conference-native';

export function useOriginalVoicesVolume(peers: Map<string, PeerState>, volume: number): void {
  const appliedRef = useRef(new Map<string, number>());
  useEffect(() => {
    const tracks: VolumeTrack[] = [];
    for (const peer of peers.values()) {
      for (const track of peer.stream.getAudioTracks()) {
        tracks.push({ id: track.id, setVolume: (gain) => track._setVolume(gain) });
      }
    }
    applyTrackVolume(tracks, appliedRef.current, volume);
  }, [peers, volume]);
}
