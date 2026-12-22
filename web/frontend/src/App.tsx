import LoginPage from './page/login/LoginPage'
import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import OfficePage from './page/office/OfficePage'
import FormerPage from './page/former/FormerPage'
import { hasSession } from './auth/session'
import { lazy, Suspense } from 'react'
import OfficeProvider from './office/OfficeProvider'

// the seat pulls in xterm.js: load it only when a seat is opened
const EmployeePage = lazy(() => import('./page/employee/EmployeePage'))

// RequireAuth only hides pages from a browser that is plainly signed out;
// the backend checks the session on every API call (a 401 sends the user
// back to /login, see apiClient.ts). Every signed-in page shares one office
// watcher (OfficeProvider): the team's status and "needs you" notices.
function SignedIn() {
  if (!hasSession()) {
    return <Navigate to="/login" replace />
  }

  return (
    <OfficeProvider>
      <Outlet />
    </OfficeProvider>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<SignedIn />}>
        <Route path="/" element={<OfficePage />} />
        <Route path="/former" element={<FormerPage />} />
        <Route
          path="/employees/:id"
          element={(
            <Suspense fallback={null}>
              <EmployeePage />
            </Suspense>
          )}
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
