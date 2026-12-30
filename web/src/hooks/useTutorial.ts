import { useCallback, useState } from 'react'

export function useTutorial() {
  const [version, setVersion] = useState(0)
  const mostrar = useCallback(() => setVersion((v) => v + 1), [])
  return { version, mostrar }
}
