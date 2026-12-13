import axios from 'axios';

const TOKEN_KEY = 'cloudrift_token';
const EMAIL_KEY = 'cloudrift_email';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredEmail() {
  try {
    return localStorage.getItem(EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

export function setCredentials({ token, email }) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (email) localStorage.setItem(EMAIL_KEY, email);
  } catch {
    // Storage can be unavailable (private mode); the app still works for the
    // session because the interceptor reads the token from localStorage.
  }
}

export function clearCredentials() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EMAIL_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000',
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      clearCredentials();
      if (window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  },
);

export default api;

// Normalizes any API/network error into a displayable message plus
// optional field-level details, following the backend's
// { error: { message, details } } shape.
export function apiErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const data = error && error.response ? error.response.data : null;
  const apiError = data && data.error ? data.error : null;

  if (apiError && apiError.message) return apiError.message;
  if (error && error.code === 'ERR_NETWORK') {
    return 'Cannot reach the server. Is the API running?';
  }
  if (error && error.message) return error.message;
  return fallback;
}

export function apiErrorDetails(error) {
  const data = error && error.response ? error.response.data : null;
  const details = data && data.error ? data.error.details : null;
  return Array.isArray(details) ? details : [];
}
