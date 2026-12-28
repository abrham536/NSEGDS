import axios from 'axios';

const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json'
  }
});

// Attach JWT token to all requests
api.interceptors.request.use(
  config => {
    const token = localStorage.getItem('token');
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  error => Promise.reject(error)
);

// Response interceptor
api.interceptors.response.use(
  response => {
    const method = (response.config?.method || 'get').toLowerCase();
    const url = response.config?.url || '';
    if (['post', 'put', 'patch', 'delete'].includes(method) && !url.includes('/notifications') && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('notifications:refresh'));
    }
    return response;
  },
  error => {
    if (error.response && error.response.status === 401) {
      // If unauthorized, clear token if expired
      const requestUrl = error.config?.url || '';
      const isAuthLifecycleRequest = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/logout');
      if (!isAuthLifecycleRequest) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;