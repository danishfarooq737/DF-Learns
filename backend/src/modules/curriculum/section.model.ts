import mongoose, { type HydratedDocument, Schema } from 'mongoose';

export interface CourseSectionAttributes {
  course: mongoose.Types.ObjectId;
  title: string;
  /** Position inside the course curriculum (0-based, dense). */
  order: number;
}

export interface CourseSectionDocument extends CourseSectionAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type CourseSectionModel = mongoose.Model<CourseSectionDocument>;

/** The public shape of a curriculum section. */
export interface CourseSectionView {
  id: string;
  title: string;
  order: number;
  lessonCount: number;
  totalDurationSeconds: number;
  createdAt: string;
  updatedAt: string;
}

const courseSectionSchema = new Schema<CourseSectionDocument, CourseSectionModel>(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
    order: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

/** Sections of one course, in curriculum order. */
courseSectionSchema.index({ course: 1, order: 1 }, { unique: true });

export type CourseSectionHydratedDocument = HydratedDocument<CourseSectionDocument>;

export const CourseSectionModel: CourseSectionModel =
  (mongoose.models.CourseSection as CourseSectionModel | undefined) ??
  mongoose.model<CourseSectionDocument, CourseSectionModel>(
    'CourseSection',
    courseSectionSchema,
  );
