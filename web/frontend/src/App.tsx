import LoginPage from './page/login/LoginPage'
import { Navigate, Route, Routes } from 'react-router-dom'
import OfficePage from './page/office/OfficePage'
import { hasSession } from './auth/session'
import { lazy, Suspense } from 'react'

// the seat pulls in xterm.js: load it only when a seat is opened
const EmployeePage = lazy(() => import('./page/employee/EmployeePage'))

// RequireAuth only hides pages from a browser that is plainly signed out;
// the backend checks the session on every API call (a 401 sends the user
// back to /login, see apiClient.ts).
function RequireAuth({ children }: { children: React.ReactNode }) {
  if (!hasSession()) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={(
          <RequireAuth>
            <OfficePage />
          </RequireAuth>
        )}
      />
      <Route
        path="/employees/:id"
        element={(
          <RequireAuth>
            <Suspense fallback={null}>
              <EmployeePage />
            </Suspense>
          </RequireAuth>
        )}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
