const WINDOW_SECONDS = 10

export function createDamageMeter() {
  const seconds = Array<number>(WINDOW_SECONDS).fill(-Infinity)
  const damage = Array<number>(WINDOW_SECONDS).fill(0)
  return {
    hit(now: number, health: number, amount: number) {
      const second = Math.floor(now / 1000)
      const index = second % WINDOW_SECONDS
      if (seconds[index] !== second) {
        seconds[index] = second
        damage[index] = 0
      }
      damage[index] += Math.min(health, amount)
    },
    dps(now: number) {
      const second = Math.floor(now / 1000)
      let total = 0
      for (let i = 0; i < WINDOW_SECONDS; i++) {
        if (seconds[i] <= second && seconds[i] > second - WINDOW_SECONDS) total += damage[i]
      }
      return total / WINDOW_SECONDS
    },
    clear() {
      seconds.fill(-Infinity)
      damage.fill(0)
    },
  }
}
