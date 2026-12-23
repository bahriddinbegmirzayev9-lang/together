import { create } from 'zustand'

export const SYMBOLS = ['heart', 'star', 'moon', 'sun', 'flower', 'note'] as const
export type Symbol = (typeof SYMBOLS)[number]

export interface Card {
  id: number
  symbol: Symbol
  flipped: boolean
  matched: boolean
}

function deal(): Card[] {
  const deck = [...SYMBOLS, ...SYMBOLS].map((symbol, id) => ({ id, symbol, flipped: false, matched: false }))
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck.map((c, i) => ({ ...c, id: i }))
}

interface Game {
  cards: Card[]
  open: number[]
  scores: [number, number]
  turn: 0 | 1
  locked: boolean
  matched: number
  total: number
  message: string
  round: number
  flip: (id: number) => void
  reset: () => void
}

export const useGame = create<Game>((set, get) => ({
  cards: deal(),
  open: [],
  scores: [0, 0],
  turn: 0,
  locked: false,
  matched: 0,
  total: SYMBOLS.length,
  message: '',
  round: 0,
  flip: (id) => {
    const g = get()
    const card = g.cards[id]
    if (g.locked || card.flipped || card.matched) return
    const cards = g.cards.map((c) => (c.id === id ? { ...c, flipped: true } : c))
    const open = [...g.open, id]
    set({ cards, open })
    if (open.length < 2) return
    const [a, b] = open
    if (cards[a].symbol === cards[b].symbol) {
      const scores = [...g.scores] as [number, number]
      scores[g.turn]++
      const matched = g.matched + 1
      const done = matched === g.total
      set({
        cards: cards.map((c) => (c.id === a || c.id === b ? { ...c, matched: true } : c)),
        open: [],
        scores,
        matched,
        message: done
          ? scores[0] === scores[1]
            ? 'A perfect tie — together, as it should be.'
            : `Player ${scores[0] > scores[1] ? 1 : 2} wins the round!`
          : '',
      })
    } else {
      set({ locked: true })
      setTimeout(() => {
        set((s) => ({
          cards: s.cards.map((c) => (c.id === a || c.id === b ? { ...c, flipped: false } : c)),
          open: [],
          locked: false,
          turn: (1 - s.turn) as 0 | 1,
        }))
      }, 1100)
    }
  },
  reset: () => set((s) => ({ cards: deal(), open: [], scores: [0, 0], turn: 0, locked: false, matched: 0, message: '', round: s.round + 1 })),
}))
