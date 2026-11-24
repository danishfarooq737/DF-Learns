import mongoose, { type HydratedDocument, Schema } from 'mongoose';

/**
 * In-app notification types (brief §7). Each type maps to one
 * server-side trigger — notifications are created at the moment the
 * event happens, inside the service that performs it. There is no
 * polling job and no email in this sprint (the email provider is still
 * the log provider from Sprint 2).
 */
export const NOTIFICATION_TYPES = [
  'course_approved',
  'course_rejected',
  'course_published',
  'enrollment_confirmed',
  'enrollment_new',
  'quiz_passed',
  'quiz_failed',
  'certificate_issued',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationAttributes {
  user: mongoose.Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  /** Related entities, for deep-linking in the UI. All optional. */
  courseId?: mongoose.Types.ObjectId | undefined;
  quizId?: mongoose.Types.ObjectId | undefined;
  certificateId?: mongoose.Types.ObjectId | undefined;
  enrollmentId?: mongoose.Types.ObjectId | undefined;
  read: boolean;
}

export interface NotificationDocument extends NotificationAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationModel = mongoose.Model<NotificationDocument>;

/** The public shape of a notification, as list endpoints return it. */
export interface NotificationView {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  courseId?: string;
  quizId?: string;
  certificateId?: string;
  enrollmentId?: string;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

const notificationSchema = new Schema<NotificationDocument, NotificationModel>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: false },
    quizId: { type: Schema.Types.ObjectId, ref: 'Quiz', required: false },
    certificateId: { type: Schema.Types.ObjectId, ref: 'Certificate', required: false },
    enrollmentId: { type: Schema.Types.ObjectId, ref: 'Enrollment', required: false },
    read: { type: Boolean, default: false, required: true },
  },
  { timestamps: true },
);

/** A user's notification list, newest first, plus the unread count. */
notificationSchema.index({ user: 1, createdAt: -1 });
/** Unread-count queries filter on read first. */
notificationSchema.index({ user: 1, read: 1 });

export type NotificationHydratedDocument = HydratedDocument<NotificationDocument>;

export const NotificationModel: NotificationModel =
  (mongoose.models.Notification as NotificationModel | undefined) ??
  mongoose.model<NotificationDocument, NotificationModel>(
    'Notification',
    notificationSchema,
  );

/** Converts a notification document into its public shape. */
export function toNotificationView(
  notification: NotificationDocument,
): NotificationView {
  const view: NotificationView = {
    id: notification.id as string,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    read: notification.read,
    createdAt: notification.createdAt.toISOString(),
    updatedAt: notification.updatedAt.toISOString(),
  };
  if (notification.courseId !== undefined) {
    view.courseId = notification.courseId.toString();
  }
  if (notification.quizId !== undefined) {
    view.quizId = notification.quizId.toString();
  }
  if (notification.certificateId !== undefined) {
    view.certificateId = notification.certificateId.toString();
  }
  if (notification.enrollmentId !== undefined) {
    view.enrollmentId = notification.enrollmentId.toString();
  }
  return view;
}
