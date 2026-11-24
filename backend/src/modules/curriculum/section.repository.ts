import mongoose from 'mongoose';
import { sessionOptions } from '../../utils/transaction';
import {
  CourseSectionModel,
  type CourseSectionDocument,
} from './section.model';

export async function findSectionById(
  sectionId: string,
): Promise<CourseSectionDocument | null> {
  return CourseSectionModel.findById(sectionId).exec();
}

export async function listSectionsForCourse(
  courseId: string,
): Promise<CourseSectionDocument[]> {
  return CourseSectionModel.find({ course: courseId }).sort({ order: 1 }).exec();
}

export async function findMaxSectionOrder(courseId: string): Promise<number> {
  const lastSection = await CourseSectionModel.findOne({ course: courseId })
    .sort({ order: -1 })
    .select('order')
    .exec();
  return lastSection === null ? -1 : lastSection.order;
}

export async function createSection(attributes: {
  course: mongoose.Types.ObjectId;
  title: string;
  order: number;
}): Promise<CourseSectionDocument> {
  const section = new CourseSectionModel(attributes);
  await section.save();
  return section;
}

/** Persists changes made to a loaded section document. */
export async function saveSection(section: CourseSectionDocument): Promise<CourseSectionDocument> {
  await section.save();
  return section;
}

export async function deleteSectionById(
  sectionId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await CourseSectionModel.deleteOne({ _id: sectionId }, sessionOptions(session)).exec();
}

export async function deleteSectionsForCourse(
  courseId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  await CourseSectionModel.deleteMany({ course: courseId }, sessionOptions(session)).exec();
}

/** Applies a new order (0-based) to the given sections in one write. */
export async function setSectionOrders(
  orderedSectionIds: string[],
  session?: mongoose.ClientSession,
): Promise<void> {
  // Two phases: first move every section to a unique temporary order far
  // above any real order, then apply the final orders. Without the
  // temporary step, swapping two orders would violate the unique
  // {course, order} index mid-write (setting order 0 while another
  // section of the same course still holds order 0).
  const temporaryOffset = 1_000_000;
  const options = sessionOptions(session);
  const temporaryOperations = orderedSectionIds.map((sectionId, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(sectionId) },
      update: { $set: { order: index + temporaryOffset } },
    },
  }));
  await CourseSectionModel.bulkWrite(temporaryOperations, options);
  const finalOperations = orderedSectionIds.map((sectionId, index) => ({
    updateOne: {
      filter: { _id: new mongoose.Types.ObjectId(sectionId) },
      update: { $set: { order: index } },
    },
  }));
  await CourseSectionModel.bulkWrite(finalOperations, options);
}
