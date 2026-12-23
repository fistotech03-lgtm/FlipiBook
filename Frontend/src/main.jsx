import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { QueryClientProvider } from '@tanstack/react-query';
import { store } from './store';
import { queryClient } from './queryClient';
import axios from 'axios';
import 'swiper/css/bundle';
import './index.css';
import App from './App.jsx';
import { injectFonts } from './config/fonts';
import { attachAuthInterceptors } from './utils/auth/tokenRefreshCoordinator';

// Local display fonts (/public/lib/Fonts)
injectFonts();

// Guarantee all axios calls across all components send HttpOnly auth cookies, CSRF header, and coordinate token refresh
axios.defaults.withCredentials = true;
attachAuthInterceptors(axios);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </Provider>
  </StrictMode>,
);
