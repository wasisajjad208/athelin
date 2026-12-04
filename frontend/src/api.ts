import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { requireRulesReview } from './rules';

const BASE = Constants.expoConfig?.extra?.backendUrl ?? process.env.EXPO_PUBLIC_BACKEND_URL;
const TOKEN_KEY = 'athlo_token';

export async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function setToken(token: string | null) {
  if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
  else await AsyncStorage.removeItem(TOKEN_KEY);
}

async function headers(extra: Record<string, string> = {}) {
  const token = await getToken();
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, { headers: await headers() });
  if (!res.ok) throw await toError(res);
  return res.json();
}

export async function apiPost<T>(path: string, body?: any): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method: 'POST',
    headers: await headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await toError(res);
  return res.json();
}

export async function apiPut<T>(path: string, body?: any): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method: 'PUT',
    headers: await headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await toError(res);
  return res.json();
}

export async function apiPatch<T>(path: string, body?: any): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method: 'PATCH',
    headers: await headers(),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await toError(res);
  return res.json();
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method: 'DELETE',
    headers: await headers(),
  });
  if (!res.ok) throw await toError(res);
  return res.json();
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public retryAfter = 0) { super(message); }
}

async function toError(res: Response): Promise<Error> {
  const rulesVersion = res.headers.get('X-Rules-Version');
  if (res.status === 403 && rulesVersion) requireRulesReview(rulesVersion);
  try {
    const data = await res.json();
    const detail = data.detail;
    let msg: string;
    if (typeof detail === 'string') msg = detail;
    else if (Array.isArray(detail))
      msg = detail.map((e: any) => e?.msg || JSON.stringify(e)).join(', ');
    else msg = JSON.stringify(data);
    return new ApiError(msg, res.status, Number(res.headers.get('Retry-After')) || 0);
  } catch {
    return new ApiError(res.status >= 500 ? 'The service is temporarily unavailable. Please try again.' : `HTTP ${res.status}`, res.status, Number(res.headers.get('Retry-After')) || 0);
  }
}

export type User = {
  user_id: string;
  email: string;
  name: string;
  role: 'client' | 'trainer' | 'admin';
  email_verified: boolean;
  subscription_tier?: 'free' | 'pro';
  phone_verified: boolean;
  profile_verified: boolean;
  trainer_profile_complete: boolean;
  accepted_rules_version: string | null;
  current_rules_version: string;
  rules_accepted_at: string | null;
  rules_acceptance_required: boolean;
  avatar_url?: string | null;
  created_at: string;
};

export type Trainer = {
  user_id: string;
  name: string;
  avatar_url?: string | null;
  city: string;
  country: string;
  specializations: string[];
  years_experience: number;
  gym_affiliation?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  certifications: string[];
  bio: string;
  online_rate: number;
  in_person_rate: number;
  available: boolean;
  rating: number;
  reviews_count: number;
  featured: boolean;
  contact?: { phone?: string; whatsapp?: string } | null;
};

export type Booking = {
  package_booking_id?: string | null;
  package_session_index?: number | null;
  package_session_count?: number | null;
  training_venue?: { name: string; address: string; city: string } | null;
  booking_id: string;
  trainer_id: string;
  client_id: string;
  trainer_name: string;
  client_name: string;
  session_type: 'online' | 'in_person';
  scheduled_at: string;
  status: 'pending' | 'accepted' | 'paid' | 'completed' | 'rejected' | 'cancelled' | 'no_show_client' | 'no_show_trainer';
  notes: string;
  rate: number;
  paid?: boolean;
  created_at: string;
};

export type Thread = {
  thread_id: string;
  other_user_id: string;
  other_user_name: string;
  other_user_avatar?: string | null;
  last_message?: string | null;
  last_message_at?: string | null;
  contact_unlocked: boolean;
};

export type Message = {
  message_id: string;
  thread_id: string;
  sender_id: string;
  text: string;
  created_at: string;
};

export type Review = {
  review_id: string;
  trainer_id: string;
  client_id: string;
  client_name: string;
  rating: number;
  comment: string;
  created_at: string;
};
