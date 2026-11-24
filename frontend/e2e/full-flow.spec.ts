import { expect, test } from '@playwright/test';
import {
  SEED_ADMIN,
  SEED_INSTRUCTOR,
  STRONG_PASSWORD,
  registerStudentViaUi,
  signInViaUi,
  signOutViaUi,
} from './helpers';

/**
 * The full 14-step user journey (brief §9), end to end in a real
 * browser against the real backend + real mongod + seeded data.
 *
 * SKIPPED on this VM — the Hatch Chromium build force-enables Local
 * Network Access checks and blocks every navigation from about:blank
 * to localhost with net::ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS
 * ("initiated by a public page"). Verified 23 Nov 2026 that none of
 * these unblock it: --disable-features=LocalNetworkAccessChecks,
 * granting the local-network-access permission, CDP Page.navigate with
 * transitionType typed/address_bar/link, and the VM-IP route (proxy
 * intercepts it). Playwright also forbids startup-URL args, and
 * downloading upstream Chromium needs an egress approval (the
 * `npx playwright install` run waits on one). The identical journey
 * runs at the API level in api-flow.spec.ts and passes; the UI itself
 * is covered by the jsdom suite (`npm test`). Un-skip this spec the
 * day a non-Hatch browser is available on the VM — no other change
 * is needed.
 */
test.skip('full journey: register → course → enroll → learn → quiz → certificate', async ({
  page,
}) => {
  const runId = Date.now().toString(36);
  const studentEmail = `e2e-student-${runId}@example.com`;
  const courseTitle = `E2E Automation Course ${runId}`;

  // 1. A new student registers through the UI.
  await registerStudentViaUi(page, studentEmail);

  // 2. The seeded instructor signs in and creates a course.
  await signInViaUi(page, SEED_INSTRUCTOR.email, SEED_INSTRUCTOR.password);
  await page.goto('/my-courses/new');
  await page.getByLabel('Title').fill(courseTitle);
  await page.getByLabel('Description').fill('A course created by the Playwright E2E suite.');
  await page.getByLabel('Category').selectOption({ index: 1 });
  await page.getByLabel('Learning objectives (one per line)').fill('Automate everything');
  await page.getByRole('button', { name: 'Create course' }).click();
  await expect(page).toHaveURL(/\/my-courses\/[^/]+\/curriculum/);
  const curriculumUrl = page.url();
  const courseId = curriculumUrl.split('/my-courses/')[1]?.split('/')[0] as string;

  // 3. Curriculum: one section, two text lessons.
  await page.getByLabel('New section title').fill('Getting Started');
  await page.getByRole('button', { name: 'Add section' }).click();
  await expect(page.getByText('Getting Started')).toBeVisible();

  for (const lesson of [
    { title: 'Welcome', content: 'Welcome to the E2E course.' },
    { title: 'Setup', content: 'Install the tools first.' },
  ]) {
    await page.getByRole('button', { name: 'Add lesson' }).first().click();
    await page.getByLabel('Lesson title').fill(lesson.title);
    await page.getByLabel('Lesson text').fill(lesson.content);
    await page.getByRole('button', { name: 'Add lesson', exact: true }).click();
    await expect(page.getByText(lesson.title)).toBeVisible();
  }

  // 4. Submit the course for review.
  await page.goto('/my-courses');
  await expect(page.getByText(courseTitle)).toBeVisible();
  await page.getByRole('button', { name: 'Submit', exact: true }).first().click();
  await page.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await expect(page.getByText('Submitted', { exact: true }).first()).toBeVisible();

  // 5. The seeded admin approves it.
  await signOutViaUi(page);
  await signInViaUi(page, SEED_ADMIN.email, SEED_ADMIN.password);
  await page.goto('/admin/courses');
  await page.getByPlaceholder('Search courses').fill(courseTitle);
  await expect(page.getByText(courseTitle)).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).first().click();
  await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();

  // 6. The instructor publishes it.
  await signOutViaUi(page);
  await signInViaUi(page, SEED_INSTRUCTOR.email, SEED_INSTRUCTOR.password);
  await page.goto('/my-courses');
  await page.getByRole('button', { name: 'Publish' }).first().click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Published', { exact: true }).first()).toBeVisible();

  // 7. The instructor creates + publishes a one-question quiz.
  await page.goto(`/my-courses/${courseId}/quizzes`);
  await page.getByLabel('Title').first().fill('E2E Basics Quiz');
  await page.getByLabel('Description').first().fill('One question, one point.');
  await page.getByRole('button', { name: 'Create quiz' }).click();
  await expect(page.getByText('E2E Basics Quiz')).toBeVisible();
  await page.getByRole('button', { name: 'Add question' }).first().click();
  await page.getByLabel('Question').fill('What is 2 + 2?');
  await page.getByPlaceholder('Option 1').fill('3');
  await page.getByPlaceholder('Option 2').fill('4');
  await page.getByLabel('Mark option 2 as correct').click();
  await page.getByRole('button', { name: 'Add question', exact: true }).click();
  await expect(page.getByText('What is 2 + 2?')).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).first().click();
  await expect(page.getByText('Published', { exact: true }).first()).toBeVisible();

  // 8. The student signs in, finds the course in the catalog, enrolls.
  await signOutViaUi(page);
  await signInViaUi(page, studentEmail, STRONG_PASSWORD);
  await page.goto('/courses');
  await page.getByPlaceholder('Search courses').fill(courseTitle);
  await page.getByText(courseTitle).first().click();
  await expect(page).toHaveURL(new RegExp(`/courses/${courseId}$`));
  await page.getByRole('button', { name: /Enroll now/ }).click();
  await expect(page.getByRole('link', { name: 'Continue learning' })).toBeVisible();

  // 9. Learn: open each lesson and mark it complete.
  await page.goto(`/courses/${courseId}/learn`);
  await expect(page.getByText('Welcome')).toBeVisible();
  await page.getByRole('button', { name: 'Mark as complete' }).click();
  await expect(page.getByRole('button', { name: 'Completed' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Setup')).toBeVisible();
  await page.getByRole('button', { name: 'Mark as complete' }).click();
  await expect(page.getByRole('button', { name: 'Completed' })).toBeVisible();

  // 10. Take the quiz: answer correctly, submit, see the score.
  await page.goto(`/courses/${courseId}`);
  await expect(page.getByText('E2E Basics Quiz')).toBeVisible();
  await page.getByRole('link', { name: 'Take quiz' }).click();
  await expect(page.getByText('What is 2 + 2?')).toBeVisible();
  await page.getByLabel('4', { exact: true }).click();
  await page.getByRole('button', { name: 'Submit answers' }).click();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText('Passed')).toBeVisible();
  await expect(page.getByText('1/1')).toBeVisible();

  // 11. The certificate was auto-issued on completion — find it, verify it publicly.
  await page.goto('/certificates');
  await expect(page.getByText(courseTitle)).toBeVisible();
  const verifyLink = page.getByRole('link', { name: 'Verify' }).first();
  const verifyHref = await verifyLink.getAttribute('href');
  expect(verifyHref).toContain('/certificates/verify/DFL-');
  const certificateId = verifyHref?.split('/certificates/verify/')[1] as string;

  // Public verification works without being signed in.
  await signOutViaUi(page);
  await page.goto(`/certificates/verify/${certificateId}`);
  await expect(page.getByText('Certificate verified')).toBeVisible();
  await expect(page.getByText(courseTitle)).toBeVisible();

  // 12. Instructor analytics show the new course with its enrollment.
  await signInViaUi(page, SEED_INSTRUCTOR.email, SEED_INSTRUCTOR.password);
  await page.goto('/instructor/analytics');
  await expect(page.getByText(courseTitle)).toBeVisible();
  await expect(page.getByText('Total enrollments')).toBeVisible();

  // 13. The instructor got a notification about the new enrollment.
  await page.getByRole('button', { name: /Notifications|View notifications/i }).click();
  await expect(page.getByText(/enrolled in/i)).toBeVisible();
});
