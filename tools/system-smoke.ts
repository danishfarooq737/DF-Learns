import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

/**
 * Live system smoke test for the DF Learn free-features build.
 * Starts a real MongoDB (memory server), seeds real data, boots the
 * BUILT backend (dist/server.js), and exercises the full journey over
 * HTTP: auth, enrollments, gamification hooks, forum, notes/bookmarks,
 * bundles, coupons, analytics, CSV export, social publisher, and
 * regression checks on certificates/courses.
 *
 * Run from the backend folder (after `npm run build`):
 *   npx tsx tools/system-smoke.ts
 * or point it at another checkout:
 *   DF_LEARN_BACKEND=C:\Users\pc\Desktop\LLM\backend npx tsx tools/system-smoke.ts
 * Exits non-zero if any check fails. Nothing here touches the repo.
 */

const BACKEND_DIR =
  process.env.DF_LEARN_BACKEND ?? process.argv[2] ?? '/home/hatch/workspace/df-learn/backend';
const API_BASE_URL = 'http://127.0.0.1:5001/api/v1';

const failures: string[] = [];
const passes: string[] = [];

function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    passes.push(name);
    console.log(`PASS ${name}`);
  } else {
    failures.push(name);
    console.log(`FAIL ${name}${detail === undefined ? '' : ` — ${detail}`}`);
  }
}

interface ApiResult {
  status: number;
  body: Record<string, unknown>;
  text: string;
  contentType: string;
}

async function api(
  method: string,
  path: string,
  token?: string,
  payload?: Record<string, unknown>,
): Promise<ApiResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token !== undefined) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    body = {};
  }
  return {
    status: response.status,
    body,
    text,
    contentType: response.headers.get('content-type') ?? '',
  };
}

function dataField(result: ApiResult): Record<string, unknown> {
  return result.body.data as Record<string, unknown>;
}

async function waitForHealth(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        signal: AbortSignal.timeout(3000),
      });
      if (response.status === 200) {
        return true;
      }
    } catch {
      // Server is not up yet; keep waiting.
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });
  }
  return false;
}

async function login(email: string, password: string): Promise<string> {
  const result = await api('POST', '/auth/login', undefined, { email, password });
  check(`login ${email}`, result.status === 200, `status ${result.status}`);
  return dataField(result).accessToken as string;
}

async function main(): Promise<void> {
  const mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: '5001',
    NODE_ENV: 'test',
    MONGODB_URI: mongoUri,
    FRONTEND_URL: 'http://localhost:5174',
    JWT_ACCESS_SECRET: 'smoke-access-secret-that-is-long-enough',
    JWT_REFRESH_SECRET: 'smoke-refresh-secret-that-is-long-enough',
    AI_PROVIDER: 'stub',
    LOG_LEVEL: 'warn',
    CERTIFICATE_STORAGE_PATH: join(tmpdir(), 'df-learn-smoke-certs'),
  };

  const seed = spawnSync('npx', ['tsx', 'src/scripts/seed.ts'], {
    cwd: BACKEND_DIR,
    env: serverEnv,
    encoding: 'utf8',
    timeout: 120000,
  });
  check('seed script exits 0', seed.status === 0, seed.stderr.slice(-500));
  if (seed.status !== 0) {
    console.log(seed.stdout.slice(-2000));
    console.log(seed.stderr.slice(-2000));
  }

  const server: ChildProcess = spawn('node', ['dist/server.js'], {
    cwd: BACKEND_DIR,
    env: serverEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout?.on('data', (chunk: Buffer) => {
    serverLog += chunk.toString();
  });
  server.stderr?.on('data', (chunk: Buffer) => {
    serverLog += chunk.toString();
  });

  try {
    check('built backend becomes healthy', await waitForHealth(30000));

    const adminToken = await login('admin@dflearn.dev', 'SeedPass123');
    const studentToken = await login('danish@dflearn.dev', 'SeedPass123');

    const myEnrollments = await api('GET', '/enrollments/my', studentToken);
    check('student has seeded enrollments', myEnrollments.status === 200, `status ${myEnrollments.status}`);
    const enrollments = dataField(myEnrollments).enrollments as Array<Record<string, unknown>>;
    const firstEnrollment = enrollments[0] as Record<string, unknown>;
    const courseId = (firstEnrollment.course as Record<string, unknown>).id as string;
    const progress = await api('GET', `/courses/${courseId}/progress`, studentToken);
    check('course progress loads', progress.status === 200, `status ${progress.status}`);
    const lessons = dataField(progress).lessons as Array<Record<string, unknown>>;
    const lessonId = lessons[0]?.lessonId as string;

    // Gamification: the seed completed lessons through the real service,
    // so the wired hook must have awarded points during seeding.
    const gamification = await api('GET', '/gamification/my', studentToken);
    const summary = dataField(gamification).summary as Record<string, unknown>;
    check(
      'gamification summary shows seeded points',
      gamification.status === 200 && (summary.points as number) >= 50,
      `status ${gamification.status}, points ${String(summary.points)}`,
    );
    check(
      'first_lesson badge awarded by seed',
      Array.isArray(summary.badges) && (summary.badges as Array<string>).includes('first_lesson'),
      JSON.stringify(summary.badges),
    );
    const leaderboard = await api('GET', '/gamification/leaderboard?limit=10', studentToken);
    check(
      'leaderboard lists seeded students',
      leaderboard.status === 200 &&
        (dataField(leaderboard).leaderboard as Array<unknown>).length >= 1,
      `status ${leaderboard.status}`,
    );

    // Forum on the enrolled course.
    const thread = await api('POST', `/courses/${courseId}/forum/threads`, studentToken, {
      title: 'Smoke test question',
      body: 'Does the live forum work?',
    });
    check('forum thread created live', thread.status === 201, `status ${thread.status}`);
    const threads = await api('GET', `/courses/${courseId}/forum/threads`, studentToken);
    check(
      'forum threads list live',
      threads.status === 200 && (dataField(threads).threads as Array<unknown>).length >= 1,
      `status ${threads.status}`,
    );

    // Notes + bookmarks on a real lesson.
    const note = await api('POST', `/lessons/${lessonId}/notes`, studentToken, {
      content: 'Smoke test note.',
      courseId,
    });
    check('note created live', note.status === 201, `status ${note.status}`);
    const myNotes = await api('GET', '/notes/my', studentToken);
    check(
      'my notes list live',
      myNotes.status === 200 && (dataField(myNotes).notes as Array<unknown>).length >= 1,
      `status ${myNotes.status}`,
    );
    const bookmark = await api('POST', `/lessons/${lessonId}/bookmarks`, studentToken, {
      courseId,
    });
    check('bookmark created live', bookmark.status === 201, `status ${bookmark.status}`);
    const myBookmarks = await api('GET', '/bookmarks/my', studentToken);
    check(
      'my bookmarks list live',
      myBookmarks.status === 200 &&
        (dataField(myBookmarks).bookmarks as Array<unknown>).length >= 1,
      `status ${myBookmarks.status}`,
    );

    // Bundles + coupons.
    const catalog = await api('GET', '/courses?limit=10', adminToken);
    const courses = dataField(catalog).courses as Array<Record<string, unknown>>;
    const secondCourseId = courses.find(
      (course) => course.id !== courseId,
    )?.id as string;
    const bundle = await api('POST', '/admin/bundles', adminToken, {
      name: 'Smoke Test Bundle',
      description: 'Two seeded courses, one enrollment.',
      courses: [courseId, secondCourseId],
      price: 49,
    });
    check('bundle created live', bundle.status === 201, `status ${bundle.status}`);
    const bundleId = dataField(bundle).bundle
      ? (dataField(bundle).bundle as Record<string, unknown>).id as string
      : '';
    const bundleEnroll = await api('POST', `/bundles/${bundleId}/enroll`, studentToken);
    check('bundle enrollment live', bundleEnroll.status === 201, `status ${bundleEnroll.status}`);
    const myBundles = await api('GET', '/bundles/my', studentToken);
    check(
      'my bundles list live',
      myBundles.status === 200 && (dataField(myBundles).bundles as Array<unknown>).length >= 1,
      `status ${myBundles.status}`,
    );
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const coupon = await api('POST', '/admin/coupons', adminToken, {
      code: 'SMOKE20',
      type: 'percentage',
      value: 20,
      expiresAt: future,
      usageLimit: 5,
      active: true,
    });
    check('coupon created live', coupon.status === 201, `status ${coupon.status}`);
    const validated = await api('POST', '/coupons/validate', studentToken, {
      code: 'SMOKE20',
      price: 100,
    });
    check(
      'coupon validates to 80 live',
      validated.status === 200 && dataField(validated).discountedPrice === 80,
      `status ${validated.status}, body ${JSON.stringify(validated.body)}`,
    );

    // Advanced analytics + CSV export.
    const bestSellers = await api('GET', '/admin/analytics/best-sellers?limit=5', adminToken);
    check(
      'best-sellers live',
      bestSellers.status === 200 &&
        (dataField(bestSellers).bestSellers as Array<Record<string, unknown>>)[0]?.enrollmentCount as number >= 1,
      `status ${bestSellers.status}`,
    );
    const todayKey = new Date().toISOString().slice(0, 10);
    const trends = await api(
      'GET',
      `/admin/analytics/enrollment-trends?startDate=${todayKey}&endDate=${todayKey}`,
      adminToken,
    );
    check(
      'enrollment trends live',
      trends.status === 200 && dataField(trends).totalEnrollments as number >= 1,
      `status ${trends.status}`,
    );
    const stuck = await api(
      'GET',
      `/admin/analytics/courses/${courseId}/stuck-lessons`,
      adminToken,
    );
    check('stuck-lessons live', stuck.status === 200, `status ${stuck.status}`);
    const usersCsv = await api('GET', '/admin/reports/users', adminToken);
    check(
      'users CSV live',
      usersCsv.status === 200 &&
        usersCsv.contentType.includes('text/csv') &&
        usersCsv.text.includes('danish@dflearn.dev'),
      `status ${usersCsv.status}, type ${usersCsv.contentType}`,
    );
    const coursesCsv = await api('GET', '/admin/reports/courses', adminToken);
    check(
      'courses CSV live',
      coursesCsv.status === 200 && coursesCsv.text.includes('React for Beginners'),
      `status ${coursesCsv.status}`,
    );

    // Social publisher: stub caption works, unconfigured publish refuses.
    const socialConfig = await api('GET', '/admin/social-publisher/config', adminToken);
    check(
      'social config reports all platforms unconfigured',
      socialConfig.status === 200 &&
        JSON.stringify(dataField(socialConfig).config) ===
          JSON.stringify({ platforms: { instagram: false, facebook: false, linkedin: false, tiktok: false } }),
      `status ${socialConfig.status}, body ${JSON.stringify(socialConfig.body)}`,
    );
    const caption = await api('POST', '/admin/social-publisher/caption', adminToken, {
      imageUrl: 'https://example.com/course.jpg',
      context: 'Smoke test launch',
    });
    check(
      'social caption via stub AI live',
      caption.status === 200 &&
        (dataField(caption).caption as Record<string, unknown>).provider === 'stub',
      `status ${caption.status}, body ${JSON.stringify(caption.body)}`,
    );
    const publish = await api('POST', '/admin/social-publisher/publish', adminToken, {
      imageUrl: 'https://example.com/course.jpg',
      caption: 'Smoke test post',
      platforms: ['facebook', 'instagram', 'linkedin'],
      aiGenerated: true,
    });
    check('unconfigured publish refuses with 503', publish.status === 503, `status ${publish.status}`);
    const posts = await api('GET', '/admin/social-publisher/posts', adminToken);
    check(
      'social history empty after refused publish',
      posts.status === 200 && (dataField(posts).posts as Array<unknown>).length === 0,
      `status ${posts.status}`,
    );

    // Regression: pre-existing routes still serve.
    const myCertificates = await api('GET', '/certificates/my', studentToken);
    check('my certificates live', myCertificates.status === 200, `status ${myCertificates.status}`);
    const catalogCheck = await api('GET', '/courses', studentToken);
    check('course catalog live', catalogCheck.status === 200, `status ${catalogCheck.status}`);
  } finally {
    server.kill('SIGTERM');
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });
    if (server.exitCode === null) {
      server.kill('SIGKILL');
    }
    if (serverLog.includes('Error') && failures.length > 0) {
      console.log('--- server log tail ---');
      console.log(serverLog.slice(-2000));
    }
    await mongoServer.stop();
  }

  console.log(`\nSYSTEM SMOKE: ${passes.length} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log(`Failed checks: ${failures.join(', ')}`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error('Smoke script crashed:', error);
  process.exitCode = 1;
});
