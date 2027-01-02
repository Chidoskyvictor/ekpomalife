'use client'

import { LiveKitRoom, RoomAudioRenderer, useConnectionState, useLocalParticipant, useParticipants, useSpeakingParticipants } from '@livekit/components-react'
import { ConnectionState, type RemoteParticipant } from 'livekit-client'
import { useEffect } from 'react'
import { nearbyVoice, type VoiceFace } from './nearby-voice-store'
import { VOICE_LEFT_TEXT, VoiceWatchdog } from './voice-watchdog'

/* Loaded only once you join the voice where you are, so LiveKit stays out of the main bundle.
   The mic opens by itself only when the join was a tap on the mic. Draws nothing:
   the place sheet's mic button shows the state from the store. */

function Reporter({ onError }: { onError: (text: string) => void }) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant()
  const people = useParticipants()
  const speakers = useSpeakingParticipants()
  const others = people.filter((p) => p.identity !== localParticipant.identity).length
  const talkers = speakers.filter((p) => p.identity !== localParticipant.identity && nearbyVoice.volumeOf(p.identity) > 0)
  const connection = useConnectionState()
  const talking = talkers[0] ? talkers[0].name || talkers[0].identity : null
  const talkingMore = Math.max(0, talkers.length - 1)

  useEffect(() => {
    const members: VoiceFace[] = people.map((p) => ({ id: p.identity, name: p.name || p.identity }))
    const speaking = speakers
      .filter((p) => p.identity === localParticipant.identity || nearbyVoice.volumeOf(p.identity) > 0)
      .map((p) => ({ id: p.identity, name: p.name || p.identity }))
    nearbyVoice.report({ micOn: isMicrophoneEnabled, others, talking, talkingMore, members, speaking })
  }, [isMicrophoneEnabled, others, talking, talkingMore, people, speakers, localParticipant])

  // Loud beside you, quiet further off; too far away isn't even downloaded
  useEffect(() => {
    const listen = () => {
      for (const p of people) {
        if (p.isLocal) continue
        const volume = nearbyVoice.volumeOf(p.identity)
        const remote = p as RemoteParticipant
        remote.audioTrackPublications.forEach((track) => {
          if (track.isDesired !== volume > 0) track.setSubscribed(volume > 0)
        })
        if (volume > 0) remote.setVolume(volume)
      }
    }
    listen()
    const id = window.setInterval(listen, 500)
    return () => window.clearInterval(id)
  }, [people])

  useEffect(() => {
    nearbyVoice.setToggle(async () => {
      try {
        await localParticipant.setMicrophoneEnabled(!localParticipant.isMicrophoneEnabled)
      } catch (error) {
        const name = error instanceof Error ? error.name : ''
        onError(name === 'NotAllowedError' ? 'Allow the microphone to talk.' : name === 'NotFoundError' ? 'No microphone found.' : 'Couldn’t switch your mic.')
      }
    })
    return () => nearbyVoice.setToggle(null)
  }, [localParticipant, onError])

  useEffect(() => {
    if (connection === ConnectionState.Connected && nearbyVoice.takeTalk()) void nearbyVoice.toggleMic()
  }, [connection])

  return null
}

export default function NearbyMicRoom({ url, token, onError, onLeave }: { url: string; token: string; onError: (text: string) => void; onLeave: () => void }) {
  return (
    <LiveKitRoom
      serverUrl={url}
      token={token}
      connect
      audio={false}
      video={false}
      onMediaDeviceFailure={() => onError('Allow the microphone to talk.')}
      onDisconnected={onLeave}
      style={{ display: 'contents' }}
    >
      <RoomAudioRenderer />
      <VoiceWatchdog
        onLeave={(reason) => {
          onError(VOICE_LEFT_TEXT[reason])
          onLeave()
        }}
      />
      <Reporter onError={onError} />
    </LiveKitRoom>
  )
}
