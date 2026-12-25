import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const authRedirectUrl = 'https://g4l4xy-25.github.io/christmasandnewyear/'
export const isPasswordRecoveryRedirect = typeof window !== 'undefined' && (
  new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
  || new URLSearchParams(window.location.search).get('type') === 'recovery'
)
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export type PublicWish = {
  id: string
  display_name: string
  wish: string
  created_at: string
  has_admin_reply: boolean
}

export type WishReply = {
  id: string
  wish_id: string
  author_id: string
  body: string
  created_at: string
  updated_at: string
}

export type PrivateWish = PublicWish & {
  user_id: string
  author_email?: string | null
  is_anonymous: boolean
  is_public: boolean
  is_moderated: boolean
  replies?: WishReply[]
}

export type TreeSettings = {
  accepting_wishes: boolean
  visitor_replies_enabled: boolean
  ornament_style: 'classic' | 'berry' | 'frost'
}

export type PublicResolutionStar = {
  x: number
  y: number
  size: number
  brightness: number
  shimmer: number
}

export type PrivateResolution = {
  id: string
  user_id: string | null
  resolution: string
  created_at: string
  author_email?: string | null
  star_x?: number
  star_y?: number
  star_size?: number
  star_brightness?: number
}
