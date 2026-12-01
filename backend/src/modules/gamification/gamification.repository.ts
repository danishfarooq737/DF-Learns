import mongoose from 'mongoose';
import {
  GamificationEventModel,
  UserPointsModel,
  type GamificationEventAttributes,
  type GamificationEventDocument,
  type UserPointsDocument,
} from './gamification.model';

export async function findUserPoints(
  userId: string,
): Promise<UserPointsDocument | null> {
  return UserPointsModel.findOne({ user: new mongoose.Types.ObjectId(userId) }).exec();
}

export async function createUserPoints(
  userId: string,
): Promise<UserPointsDocument> {
  const record = new UserPointsModel({
    user: new mongoose.Types.ObjectId(userId),
    points: 0,
    lessonsCompletedCount: 0,
    quizzesPassedCount: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastActivityDate: null,
    badges: [],
  });
  await record.save();
  return record;
}

export async function saveUserPoints(record: UserPointsDocument): Promise<UserPointsDocument> {
  await record.save();
  return record;
}

export async function findEvent(
  userId: string,
  kind: string,
  sourceId: string,
): Promise<GamificationEventDocument | null> {
  return GamificationEventModel.findOne({
    user: new mongoose.Types.ObjectId(userId),
    kind,
    sourceId: new mongoose.Types.ObjectId(sourceId),
  }).exec();
}

export async function createEvent(
  attributes: GamificationEventAttributes,
): Promise<GamificationEventDocument> {
  const event = new GamificationEventModel(attributes);
  await event.save();
  return event;
}

/** Top users by points, most points first. */
export async function listTopUserPoints(
  limit: number,
): Promise<UserPointsDocument[]> {
  return UserPointsModel.find({}).sort({ points: -1, updatedAt: 1 }).limit(limit).exec();
}
