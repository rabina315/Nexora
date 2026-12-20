import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { MeResponse, User } from '../types/auth';
import { api, getStoredToken, setAuthToken } from '../lib/api';

type AuthState = {
  user: User | null;
  token: string | null;
  isInitializing: boolean;
};

const initialToken = getStoredToken();
if (initialToken) {
  setAuthToken(initialToken);
}

const initialState: AuthState = {
  user: null,
  token: initialToken,
  isInitializing: Boolean(initialToken),
};

export const restoreSession = createAsyncThunk<User, void, { rejectValue: string }>(
  'auth/restoreSession',
  async (_, { rejectWithValue }) => {
    try {
      const { data } = await api.get<MeResponse>('/auth/me');
      return data.data.user;
    } catch {
      setAuthToken(null);
      return rejectWithValue('Unable to restore session');
    }
  },
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    signedIn: (state, action: PayloadAction<{ user: User; token: string }>) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isInitializing = false;
      setAuthToken(action.payload.token);
    },
    signedOut: (state) => {
      state.user = null;
      state.token = null;
      state.isInitializing = false;
      setAuthToken(null);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(restoreSession.pending, (state) => {
        state.isInitializing = true;
      })
      .addCase(restoreSession.fulfilled, (state, action) => {
        state.user = action.payload;
        state.isInitializing = false;
      })
      .addCase(restoreSession.rejected, (state) => {
        state.user = null;
        state.token = null;
        state.isInitializing = false;
      });
  },
});

export const { signedIn, signedOut } = authSlice.actions;
export default authSlice.reducer;
