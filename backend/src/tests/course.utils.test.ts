import { describe, expect, it } from 'vitest';
import { generateUniqueSlug, slugifyTitle } from '../utils/slug';
import { isAllowedCourseTransition } from '../modules/courses/course.model';
import { isAllowedVideoHost } from '../modules/curriculum/lesson.model';

describe('slugifyTitle', () => {
  it('lowercases, hyphenates and trims', () => {
    expect(slugifyTitle('  Learn React & Node.js!  ')).toBe('learn-react-node-js');
    expect(slugifyTitle('MERN Stack 101')).toBe('mern-stack-101');
    expect(slugifyTitle('C++ for Beginners')).toBe('c-for-beginners');
  });

  it('collapses repeated separators and strips accents', () => {
    expect(slugifyTitle('A  --  B')).toBe('a-b');
    expect(slugifyTitle('Café au lait')).toBe('cafe-au-lait');
  });

  it('falls back to "course" when nothing usable remains', () => {
    expect(slugifyTitle('!!!')).toBe('course');
    expect(slugifyTitle('')).toBe('course');
  });
});

describe('generateUniqueSlug', () => {
  it('returns the base slug when free, then appends -2, -3, ...', async () => {
    const takenSlugs = new Set(['react-basics', 'react-basics-2']);
    const slugExists = async (candidate: string): Promise<boolean> =>
      takenSlugs.has(candidate);

    expect(await generateUniqueSlug('react-basics', slugExists)).toBe('react-basics-3');
    expect(await generateUniqueSlug('vue-guide', slugExists)).toBe('vue-guide');
  });
});

describe('isAllowedCourseTransition', () => {
  it('allows the documented workflow and rejects everything else', () => {
    expect(isAllowedCourseTransition('draft', 'submitted')).toBe(true);
    expect(isAllowedCourseTransition('submitted', 'approved')).toBe(true);
    expect(isAllowedCourseTransition('submitted', 'draft')).toBe(true);
    expect(isAllowedCourseTransition('approved', 'published')).toBe(true);
    expect(isAllowedCourseTransition('published', 'draft')).toBe(true);
    expect(isAllowedCourseTransition('draft', 'archived')).toBe(true);
    expect(isAllowedCourseTransition('submitted', 'archived')).toBe(true);

    expect(isAllowedCourseTransition('draft', 'approved')).toBe(false);
    expect(isAllowedCourseTransition('draft', 'published')).toBe(false);
    expect(isAllowedCourseTransition('submitted', 'published')).toBe(false);
    expect(isAllowedCourseTransition('approved', 'submitted')).toBe(false);
    expect(isAllowedCourseTransition('published', 'approved')).toBe(false);
    expect(isAllowedCourseTransition('archived', 'draft')).toBe(false);
    expect(isAllowedCourseTransition('archived', 'published')).toBe(false);
  });
});

describe('isAllowedVideoHost', () => {
  it('allows YouTube and Vimeo hosts (and their subdomains)', () => {
    expect(isAllowedVideoHost('www.youtube.com')).toBe(true);
    expect(isAllowedVideoHost('youtu.be')).toBe(true);
    expect(isAllowedVideoHost('player.vimeo.com')).toBe(true);
    expect(isAllowedVideoHost('vimeo.com')).toBe(true);
  });

  it('rejects every other host', () => {
    expect(isAllowedVideoHost('example.com')).toBe(false);
    expect(isAllowedVideoHost('youtube.com.evil.com')).toBe(false);
    expect(isAllowedVideoHost('notyoutube.com')).toBe(false);
  });
});
