import { apiRequest } from '@/lib/api-client';
import type {
  GeneratedCaption,
  SocialPlatform,
  SocialPost,
  SocialPostListResponse,
  SocialPublisherConfig,
} from '@/types/api';

export interface GenerateCaptionInput {
  imageUrl?: string;
  imageBase64?: string;
  imageMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  context?: string;
}

export interface PublishPostInput {
  imageUrl?: string;
  imageBase64?: string;
  imageMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  caption: string;
  hashtags: string[];
  platforms: SocialPlatform[];
  aiGenerated: boolean;
}

const SOCIAL_PUBLISHER_BASE = '/admin/social-publisher';

/** POST /api/v1/admin/social-publisher/caption — AI caption + hashtags. */
export async function generateSocialCaption(
  input: GenerateCaptionInput,
): Promise<{ caption: GeneratedCaption }> {
  return apiRequest<{ caption: GeneratedCaption }>(`${SOCIAL_PUBLISHER_BASE}/caption`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** POST /api/v1/admin/social-publisher/publish — one-click publish. */
export async function publishSocialPost(
  input: PublishPostInput,
): Promise<{ post: SocialPost }> {
  return apiRequest<{ post: SocialPost }>(`${SOCIAL_PUBLISHER_BASE}/publish`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** GET /api/v1/admin/social-publisher/posts — admin post history. */
export async function listSocialPosts(
  page = 1,
  limit = 12,
): Promise<SocialPostListResponse> {
  return apiRequest<SocialPostListResponse>(
    `${SOCIAL_PUBLISHER_BASE}/posts?page=${page}&limit=${limit}`,
  );
}

/** GET /api/v1/admin/social-publisher/posts/:postId — one history entry. */
export async function getSocialPost(postId: string): Promise<{ post: SocialPost }> {
  return apiRequest<{ post: SocialPost }>(`${SOCIAL_PUBLISHER_BASE}/posts/${postId}`);
}

/** GET /api/v1/admin/social-publisher/config — configured platforms (booleans only). */
export async function getSocialPublisherConfig(): Promise<{
  config: SocialPublisherConfig;
}> {
  return apiRequest<{ config: SocialPublisherConfig }>(`${SOCIAL_PUBLISHER_BASE}/config`);
}
