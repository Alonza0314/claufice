import { useEffect, useState } from 'react'

// "now" in ms, renewed every `everyMs`: keeps relative times ("3 分鐘前",
// "剩 8 分鐘") fresh without a read of the API.
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
  return now
}
