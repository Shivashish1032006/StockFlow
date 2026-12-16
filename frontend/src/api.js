import axios from 'axios'

const envBase =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  ''

export const API_BASE =
  envBase && !envBase.includes('localhost') && !envBase.includes('127.0.0.1')
    ? envBase
    : '/api'

export const api = axios.create({
  baseURL: API_BASE,
})

api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('stockflow-token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  } catch {
    // ignore storage errors
  }
  return config
})
