import {
  SocialPostModel,
  type SocialPostAttributes,
  type SocialPostDocument,
} from './socialPost.model';

/** Inserts one social post row (the publish history record). */
export async function createSocialPost(
  attributes: SocialPostAttributes,
): Promise<SocialPostDocument> {
  const post = new SocialPostModel(attributes);
  await post.save();
  return post;
}

/** Admin post history, newest first. */
export async function listSocialPosts(
  skip: number,
  limit: number,
): Promise<SocialPostDocument[]> {
  return SocialPostModel.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).exec();
}

export async function countSocialPosts(): Promise<number> {
  return SocialPostModel.countDocuments({}).exec();
}

/** Loads one post by id, or null. */
export async function findSocialPostById(
  postId: string,
): Promise<SocialPostDocument | null> {
  return SocialPostModel.findById(postId).exec();
}
