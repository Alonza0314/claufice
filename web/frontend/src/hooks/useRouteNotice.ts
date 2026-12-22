import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

// A toast handed to the next page through navigation state (a page's own
// toasts go away with it): navigate(path, { state: routeNotice('...') }).
export interface RouteNotice {
  notice: string
  tone: 'success' | 'error'
}

export function routeNotice(notice: string, tone: RouteNotice['tone'] = 'success'): RouteNotice {
  return { notice, tone }
}

function isRouteNotice(value: unknown): value is RouteNotice {
  return typeof value === 'object' && value !== null && typeof (value as RouteNotice).notice === 'string'
}

// Shows the notice the page was opened with, once: the state is cleared so a
// reload or going back does not show it again.
export function useRouteNotice(addSuccess: (message: string) => void, addError: (message: string) => void) {
  const location = useLocation()
  const navigate = useNavigate()
  const state: unknown = location.state
  // the history entry already shown (StrictMode runs effects twice in dev)
  const shown = useRef<string | null>(null)

  useEffect(() => {
    if (!isRouteNotice(state) || shown.current === location.key) return
    shown.current = location.key
    if (state.tone === 'error') addError(state.notice)
    else addSuccess(state.notice)
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }, [state, addSuccess, addError, navigate, location.key, location.pathname, location.search])
}
