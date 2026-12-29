import React, { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [driver, setDriver] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);

  async function refreshMe() {
    const token = localStorage.getItem('shv_token');
    if (!token) {
      setUser(null);
      setDriver(null);
      setVehicles([]);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setDriver(data.driver || null);
      setVehicles(data.vehicles || []);
    } catch {
      localStorage.removeItem('shv_token');
      setUser(null);
      setDriver(null);
      setVehicles([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshMe();
  }, []);

  async function login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem('shv_token', data.token);
    setUser(data.user);
    setDriver(data.driver || null);
    await refreshMe();
    return data.user;
  }

  async function register(payload) {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('shv_token', data.token);
    setUser(data.user);
    setDriver(null);
    return data.user;
  }

  function logout() {
    localStorage.removeItem('shv_token');
    setUser(null);
    setDriver(null);
    setVehicles([]);
  }

  return (
    <AuthContext.Provider value={{ user, driver, vehicles, loading, login, register, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
