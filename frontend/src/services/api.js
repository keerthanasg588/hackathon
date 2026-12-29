import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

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

export default api;
