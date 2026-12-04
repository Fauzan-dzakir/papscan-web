import { useCallback, useRef, useState } from 'react'

export function useToast(ms = 2400) {
  const [msg, setMsg] = useState('')
  const [show, setShow] = useState(false)
  const t = useRef<number>()
  const fire = useCallback(
    (m: string) => {
      setMsg(m)
      setShow(true)
      window.clearTimeout(t.current)
      t.current = window.setTimeout(() => setShow(false), ms)
    },
    [ms],
  )
  return { msg, show, fire }
}
