import mongoose from 'mongoose';
import {
  NotificationModel,
  type NotificationAttributes,
  type NotificationDocument,
} from './notification.model';

/** Inserts one notification row. */
export async function createNotification(
  attributes: Omit<NotificationAttributes, 'read'>,
): Promise<NotificationDocument> {
  const notification = new NotificationModel({ ...attributes, read: false });
  await notification.save();
  return notification;
}

/** One user's notifications, newest first. */
export async function listNotificationsForUser(
  userId: string,
  skip: number,
  limit: number,
): Promise<NotificationDocument[]> {
  return NotificationModel.find({ user: new mongoose.Types.ObjectId(userId) })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countNotificationsForUser(userId: string): Promise<number> {
  return NotificationModel.countDocuments({
    user: new mongoose.Types.ObjectId(userId),
  }).exec();
}

export async function countUnreadForUser(userId: string): Promise<number> {
  return NotificationModel.countDocuments({
    user: new mongoose.Types.ObjectId(userId),
    read: false,
  }).exec();
}

export async function findNotificationById(
  notificationId: string,
): Promise<NotificationDocument | null> {
  return NotificationModel.findById(notificationId).exec();
}

/** Persists changes made to a loaded notification document. */
export async function saveNotification(
  notification: NotificationDocument,
): Promise<NotificationDocument> {
  await notification.save();
  return notification;
}

/** Marks every unread notification of one user as read; returns how many changed. */
export async function markAllNotificationsReadForUser(userId: string): Promise<number> {
  const result = await NotificationModel.updateMany(
    { user: new mongoose.Types.ObjectId(userId), read: false },
    { $set: { read: true } },
  ).exec();
  return result.modifiedCount;
}
