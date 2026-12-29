import axios from 'axios';

function resolveApiBaseUrl() {
  const configured = import.meta.env.VITE_API_URL;
  // When opened on a mobile phone via laptop LAN IP (e.g. http://172.40.2.13:5173),
  // swap localhost -> window.location.hostname so the phone reaches the laptop API.
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocalHost = host === 'localhost' || host === '127.0.0.1';
    if (!isLocalHost && (!configured || configured.includes('localhost') || configured.includes('127.0.0.1'))) {
      return `http://${host}:5000/api`;
    }
  }
  return configured || 'http://localhost:5000/api';
}

const baseURL = resolveApiBaseUrl();

const api = axios.create({
  baseURL,
  timeout: 10000,
});

// Automatically attach JWT token in future stages when present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('shv_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function checkBackendHealth() {
  const response = await api.get('/health');
  return response.data;
}

export function getBackendOrigin() {
  return baseURL.replace(/\/api\/?$/, '');
}

export default api;
