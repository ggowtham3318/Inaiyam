import { lazy, StrictMode, Suspense } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './app/AuthContext'
import { I18nProvider } from './app/I18nContext'
import { ProtectedRoute } from './app/ProtectedRoute'
import { PublicLayout } from './components/layout/PublicLayout'
import { Home, SimplePublicPage } from './pages/PublicPages'
import { FullPageState } from './components/layout/FullPageState'
import './styles/global.css'

const AdminLayout = lazy(() => import('./components/layout/AdminLayout').then(module => ({ default: module.AdminLayout })))
const UserLayout = lazy(() => import('./components/layout/UserLayout').then(module => ({ default: module.UserLayout })))
const LoginPage = lazy(() => import('./pages/AuthPages').then(module => ({ default: module.LoginPage })))
const SettingsPage = lazy(() => import('./pages/AppPages').then(module => ({ default: module.SettingsPage })))
const UserDashboard = lazy(() => import('./pages/AppPages').then(module => ({ default: module.UserDashboard })))
const DesignSystem = lazy(() => import('./pages/DesignSystem').then(module => ({ default: module.DesignSystem })))
const MyProfilePage = lazy(() => import('./pages/MyProfilePage').then(module => ({ default: module.MyProfilePage })))
const PrivacyPage = lazy(() => import('./pages/LegalPages').then(module => ({ default: module.PrivacyPage })))
const TermsPage = lazy(() => import('./pages/LegalPages').then(module => ({ default: module.TermsPage })))
const InterestsPage = lazy(() => import('./pages/UserPages').then(module => ({ default: module.InterestsPage })))
const ProfileDetailPage = lazy(() => import('./pages/UserPages').then(module => ({ default: module.ProfileDetailPage })))
const SearchPage = lazy(() => import('./pages/UserPages').then(module => ({ default: module.SearchPage })))
const ShortlistPage = lazy(() => import('./pages/UserPages').then(module => ({ default: module.ShortlistPage })))
const AdminContactMessagesPage = lazy(() => import('./pages/AdminPages').then(module => ({ default: module.AdminContactMessagesPage })))
const AdminDashboardPage = lazy(() => import('./pages/AdminPages').then(module => ({ default: module.AdminDashboardPage })))
const AdminDeletionRequestsPage = lazy(() => import('./pages/AdminPages').then(module => ({ default: module.AdminDeletionRequestsPage })))
const AdminReportsPage = lazy(() => import('./pages/AdminPages').then(module => ({ default: module.AdminReportsPage })))
const AdminUsersPage = lazy(() => import('./pages/AdminPages').then(module => ({ default: module.AdminUsersPage })))

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}><I18nProvider><AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Suspense fallback={<FullPageState label="Loading page…" />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<SimplePublicPage title="A more thoughtful way to meet." tamil="எங்களை பற்றி" >Inaiyam Matrimony is designed for families who want to begin with trust, clarity and a little more humanity.</SimplePublicPage>} />
            <Route path="/how-it-works" element={<SimplePublicPage title="Simple steps. Meaningful beginnings." tamil="எப்படி செயல்படுகிறது">Create your story, explore member profiles and begin a respectful conversation when a connection feels right.</SimplePublicPage>} />
            <Route path="/contact" element={<SimplePublicPage variant="contact" title="We are here to listen." tamil="தொடர்பு கொள்ள">Have a question about finding a match or creating a family profile? Our team will be ready to help.</SimplePublicPage>} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<Navigate to="/login" replace />} />
            <Route path="/register" element={<Navigate to="/login" replace />} />
          </Route>
          <Route path="/design-system" element={<DesignSystem />} />
          <Route element={<ProtectedRoute role="user" />}>
            <Route element={<UserLayout />}>
              <Route path="/complete-profile" element={<Navigate to="/app/profile" replace />} />
              <Route path="/app" element={<UserDashboard />} />
              <Route path="/app/search" element={<SearchPage />} />
              <Route path="/app/profile/:profileId" element={<ProfileDetailPage />} />
              <Route path="/app/shortlist" element={<ShortlistPage />} />
              <Route path="/app/interests" element={<InterestsPage />} />
              <Route path="/app/profile" element={<MyProfilePage />} />
              <Route path="/app/settings" element={<SettingsPage />} />
            </Route>
          </Route>
          <Route element={<ProtectedRoute role="admin" />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/approvals" element={<Navigate to="/admin/users" replace />} />
              <Route path="/admin/reports" element={<AdminReportsPage />} />
              <Route path="/admin/deletions" element={<AdminDeletionRequestsPage />} />
              <Route path="/admin/messages" element={<AdminContactMessagesPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider></I18nProvider></QueryClientProvider>
  </StrictMode>,
)
