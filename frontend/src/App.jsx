import React from 'react';
import { Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import HomePage from './pages/HomePage.jsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.jsx';
import QRVerifyPage from './pages/QRVerifyPage.jsx';
import PassengerDashboard from './pages/PassengerDashboard.jsx';
import DriverDashboard from './pages/DriverDashboard.jsx';
import PoliceDashboard from './pages/PoliceDashboard.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify" element={<QRVerifyPage />} />
          <Route path="/verify/:token" element={<QRVerifyPage />} />
          <Route
            path="/passenger"
            element={
              <ProtectedRoute roles={['PASSENGER']}>
                <PassengerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/driver"
            element={
              <ProtectedRoute roles={['DRIVER']}>
                <DriverDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/police"
            element={
              <ProtectedRoute roles={['POLICE', 'ADMIN']}>
                <PoliceDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </Layout>
    </AuthProvider>
  );
}
