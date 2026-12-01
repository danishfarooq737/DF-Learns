import mongoose from 'mongoose';
import {
  LessonBookmarkModel,
  LessonNoteModel,
  type LessonBookmarkAttributes,
  type LessonBookmarkDocument,
  type LessonNoteAttributes,
  type LessonNoteDocument,
} from './notes.model';

export async function findNoteByUserAndLesson(
  userId: string,
  lessonId: string,
): Promise<LessonNoteDocument | null> {
  return LessonNoteModel.findOne({
    user: new mongoose.Types.ObjectId(userId),
    lesson: new mongoose.Types.ObjectId(lessonId),
  }).exec();
}

export async function findNoteById(noteId: string): Promise<LessonNoteDocument | null> {
  return LessonNoteModel.findById(noteId).exec();
}

export async function createNote(attributes: LessonNoteAttributes): Promise<LessonNoteDocument> {
  const note = new LessonNoteModel(attributes);
  await note.save();
  return note;
}

export async function saveNote(note: LessonNoteDocument): Promise<LessonNoteDocument> {
  await note.save();
  return note;
}

export async function deleteNoteById(noteId: string): Promise<void> {
  await LessonNoteModel.deleteOne({ _id: noteId }).exec();
}

/** A user's own notes, newest first. */
export async function listNotesForUser(
  userId: string,
  skip: number,
  limit: number,
): Promise<LessonNoteDocument[]> {
  return LessonNoteModel.find({ user: new mongoose.Types.ObjectId(userId) })
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countNotesForUser(userId: string): Promise<number> {
  return LessonNoteModel.countDocuments({
    user: new mongoose.Types.ObjectId(userId),
  }).exec();
}

export async function findBookmarkByUserAndLesson(
  userId: string,
  lessonId: string,
): Promise<LessonBookmarkDocument | null> {
  return LessonBookmarkModel.findOne({
    user: new mongoose.Types.ObjectId(userId),
    lesson: new mongoose.Types.ObjectId(lessonId),
  }).exec();
}

export async function createBookmark(
  attributes: LessonBookmarkAttributes,
): Promise<LessonBookmarkDocument> {
  const bookmark = new LessonBookmarkModel(attributes);
  await bookmark.save();
  return bookmark;
}

export async function deleteBookmarkById(bookmarkId: string): Promise<void> {
  await LessonBookmarkModel.deleteOne({ _id: bookmarkId }).exec();
}

/** A user's own bookmarks, newest first. */
export async function listBookmarksForUser(
  userId: string,
  skip: number,
  limit: number,
): Promise<LessonBookmarkDocument[]> {
  return LessonBookmarkModel.find({ user: new mongoose.Types.ObjectId(userId) })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .exec();
}

export async function countBookmarksForUser(userId: string): Promise<number> {
  return LessonBookmarkModel.countDocuments({
    user: new mongoose.Types.ObjectId(userId),
  }).exec();
}
