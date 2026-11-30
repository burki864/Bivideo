export type ThemeMode = 'dark' | 'light';
export type MediaType = 'image' | 'video';
export type AspectRatio = '1:1' | '4:5' | '16:9' | '9:16';
export type NotificationType = 'like' | 'comment' | 'follow';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  bio: string;
  avatar_url: string | null;
  is_online: boolean;
  last_seen: string;
  theme_preference: ThemeMode;
  followers_count: number;
  following_count: number;
  posts_count: number;
  created_at: string;
  updated_at: string;
}

export interface Post {
  id: string;
  user_id: string;
  media_url: string;
  media_type: MediaType;
  aspect_ratio: AspectRatio;
  caption: string;
  location: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  profiles?: Profile;
  is_liked?: boolean;
  is_saved?: boolean;
}

export interface CommentItem {
  id: string;
  post_id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  created_at: string;
  profiles?: Profile;
  replies?: CommentItem[];
}

export interface Story {
  id: string;
  user_id: string;
  media_url: string;
  media_type: MediaType;
  caption: string | null;
  created_at: string;
  expires_at: string;
  profiles?: Profile;
  is_viewed?: boolean;
}

export interface StoryGroup {
  user: Profile;
  stories: Story[];
  hasUnviewed: boolean;
}

export interface Conversation {
  id: string;
  user_one_id: string;
  user_two_id: string;
  last_message_at: string;
  created_at: string;
  other_user?: Profile;
  last_message?: Message | null;
  unread_count?: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  recipient_id: string;
  actor_id: string;
  type: NotificationType;
  post_id: string | null;
  comment_id: string | null;
  is_read: boolean;
  created_at: string;
  actor?: Profile;
  post?: Pick<Post, 'id' | 'media_url' | 'media_type'> | null;
}

export type AppTab =
  | 'feed'
  | 'explore'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'settings';
