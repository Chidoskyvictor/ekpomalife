/* Voices in a hall carry like in a real room: clear beside you, fading, then gone (metres). */
const CLEAR = 2.3
const GONE = 6

export const voiceVolume = (distance: number) => Math.min(1, Math.max(0, (GONE - distance) / (GONE - CLEAR)))
