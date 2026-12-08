import { configureStore } from '@reduxjs/toolkit';
import adminAuthReducer from './slices/adminAuthSlice';
import uiModalReducer from '../editor/store/slices/uiModalSlice';
import activeBookReducer from '../editor/store/slices/activeBookSlice';
import pageEditorReducer from '../editor/store/slices/pageEditorSlice';
import customizedEditorReducer from '../editor/store/slices/customizedEditorSlice';

function adminIsolatedActiveBookReducer(state, action) {
  if (state === undefined) {
    const base = activeBookReducer(undefined, action);
    return { ...base, isAutoSaveEnabled: false };
  }
  return activeBookReducer(state, action);
}

export const store = configureStore({
  reducer: {
    adminAuth: adminAuthReducer,
    uiModal: uiModalReducer,
    activeBook: adminIsolatedActiveBookReducer,
    pageEditor: pageEditorReducer,
    customizedEditor: customizedEditorReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
  devTools: process.env.NODE_ENV !== 'production',
});

export default store;
