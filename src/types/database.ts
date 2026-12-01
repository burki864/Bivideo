export type ThemeMode = 'dark' | 'light';
export type WeatherEffect = 'none' | 'snow' | 'rain' | 'aurora';
export type MediaType = 'image' | 'video';
export type AspectRatio = '1:1' | '4:5' | '16:9' | '9:16';
export type StoryAudienceType = 'public' | 'followers' | 'close_friends';
export type NoteAudienceType = 'followers' | 'close_friends';
export type AudienceType = NoteAudienceType;
export type NotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'follow_request'
  | 'message'
  | 'group_invite'
  | 'call';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  bio: string;
  avatar_url: string | null;
  is_online: boolean;
  last_seen: string;
  theme_preference: ThemeMode;
  is_private: boolean;
  is_verified?: boolean;
  notifications_enabled: boolean;
  weather_effect: WeatherEffect;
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
  audience: StoryAudienceType;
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
  hasCloseFriendsStory: boolean;
}

export interface NoteItem {
  id: string;
  user_id: string;
  content: string;
  audience: NoteAudienceType;
  created_at: string;
  expires_at: string;
  profiles?: Profile;
}

export interface FollowRequest {
  id: string;
  requester_id: string;
  target_id: string;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
  requester?: Profile;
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

export interface MessageReaction {
  id: string;
  message_id: string | null;
  group_message_id: string | null;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface MessageAgreement {
  id: string;
  message_id: string | null;
  group_message_id: string | null;
  user_id: string;
  agreed: boolean;
  justification_score: number | null;
  updated_at: string;
}

export type PvpGameId = 'shooter' | 'horror' | 'zombie' | 'laser' | 'connect4';
export type PvpTeamSide = 'A' | 'B' | 'coop';

export interface PvpParticipant {
  userId: string;
  username: string;
  avatarUrl?: string | null;
  team: PvpTeamSide;
}

export interface PvpInviteData {
  id: string;
  gameId: PvpGameId;
  gameTitle: string;
  modeLabel: string;
  roomType: 'dm' | 'group';
  roomId: string;
  creatorId: string;
  creatorUsername: string;
  participants: PvpParticipant[];
  createdAt: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  media_url?: string | null;
  media_type?: MediaType | null;
  shared_post_id?: string | null;
  shared_post?: Post | null;
  pvp_data?: PvpInviteData | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  reactions?: MessageReaction[];
  agreements?: MessageAgreement[];
}

export interface GroupChat {
  id: string;
  name: string;
  description: string;
  avatar_url: string | null;
  creator_id: string;
  last_message_at: string;
  created_at: string;
  members?: GroupMember[];
  last_message?: GroupMessage | null;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  role: 'admin' | 'member';
  added_by: string | null;
  joined_at: string;
  profiles?: Profile;
}

export interface GroupMessage {
  id: string;
  group_id: string;
  sender_id: string;
  content: string;
  media_url?: string | null;
  media_type?: MediaType | null;
  shared_post_id?: string | null;
  shared_post?: Post | null;
  pvp_data?: PvpInviteData | null;
  created_at: string;
  sender?: Profile;
  reactions?: MessageReaction[];
  agreements?: MessageAgreement[];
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

export interface CallSignalPayload {
  callId: string;
  mode: 'audio' | 'video';
  roomType: 'dm' | 'group';
  roomId: string;
  roomName?: string;
  fromUserId: string;
  fromUsername: string;
  fromAvatarUrl: string | null;
  targetUserId?: string;
  participantIds?: string[];
  type: 'ring' | 'accept' | 'reject' | 'hangup' | 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export type AppTab =
  | 'feed'
  | 'reels'
  | 'explore'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'settings';
