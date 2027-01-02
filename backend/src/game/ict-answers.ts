/* The right choice (0–3) for each past question, by course and question number. Only the server has these: the phones
   hold the questions (lib/game/cbt-<course>.ts) and get the answers after they submit. A question added there needs its answer here. */
export const ICT_ANSWERS: Record<string, Record<number, number>> = {
  GST111: {
    1: 2, 3: 2, 4: 0, 5: 2, 6: 3, 7: 1, 8: 0, 9: 2, 10: 3, 12: 1, 13: 1, 14: 3, 16: 3, 19: 1,
    20: 0, 21: 3, 23: 1, 24: 0, 25: 3, 28: 1, 29: 0, 30: 2, 31: 3, 32: 1, 34: 3, 35: 0, 36: 3, 37: 2,
    38: 2, 40: 0, 41: 2, 42: 3, 43: 3, 44: 1, 45: 0, 46: 1, 48: 3, 50: 3, 55: 2, 56: 0, 62: 0, 63: 1,
    64: 2, 65: 0, 66: 3, 67: 1, 68: 0, 69: 2, 70: 3, 71: 2, 72: 3, 74: 2, 75: 2, 76: 0, 79: 0, 81: 2,
    82: 1, 84: 2, 86: 1, 87: 1, 91: 0, 92: 2, 93: 1, 94: 3, 95: 3, 96: 0, 97: 2, 100: 0, 102: 0, 104: 1,
    106: 3, 107: 3, 108: 0, 109: 1, 111: 3, 112: 3, 115: 1, 117: 0, 118: 3, 119: 0, 120: 1, 121: 3, 122: 2, 123: 3,
  },
}
