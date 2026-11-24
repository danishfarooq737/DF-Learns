import mongoose from 'mongoose';
import { z } from 'zod';
import type { NotificationType } from './notification.model';

/**
 * Zod schemas for every notification endpoint. Validation runs in
 * middleware before any business logic, so services only ever receive
 * valid data.
 */

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

/** GET /api/v1/notifications — the user's own notifications, newest first. */
export const notificationListQuerySchema = z.object({
  ...paginationQuery,
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

/** The fields a trigger supplies when creating a notification. */
export interface NotifyUserInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  courseId?: string | undefined;
  quizId?: string | undefined;
  certificateId?: string | undefined;
  enrollmentId?: string | undefined;
}

/** Builds the stored attribute shape from a trigger's input. */
export function toNotificationAttributes(input: NotifyUserInput): {
  user: mongoose.Types.ObjectId;
  type: NotifyUserInput['type'];
  title: string;
  message: string;
  courseId?: mongoose.Types.ObjectId | undefined;
  quizId?: mongoose.Types.ObjectId | undefined;
  certificateId?: mongoose.Types.ObjectId | undefined;
  enrollmentId?: mongoose.Types.ObjectId | undefined;
} {
  const attributes: {
    user: mongoose.Types.ObjectId;
    type: NotifyUserInput['type'];
    title: string;
    message: string;
    courseId?: mongoose.Types.ObjectId | undefined;
    quizId?: mongoose.Types.ObjectId | undefined;
    certificateId?: mongoose.Types.ObjectId | undefined;
    enrollmentId?: mongoose.Types.ObjectId | undefined;
  } = {
    user: new mongoose.Types.ObjectId(input.userId),
    type: input.type,
    title: input.title,
    message: input.message,
  };
  if (input.courseId !== undefined) {
    attributes.courseId = new mongoose.Types.ObjectId(input.courseId);
  }
  if (input.quizId !== undefined) {
    attributes.quizId = new mongoose.Types.ObjectId(input.quizId);
  }
  if (input.certificateId !== undefined) {
    attributes.certificateId = new mongoose.Types.ObjectId(input.certificateId);
  }
  if (input.enrollmentId !== undefined) {
    attributes.enrollmentId = new mongoose.Types.ObjectId(input.enrollmentId);
  }
  return attributes;
}
