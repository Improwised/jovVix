import { test, expect } from '../fixtures';

const API_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';

test.describe('Multiple answer quiz lifecycle', () => {

  test('imports and plays a multiple answer question', async ({ browser }) => {
    test.setTimeout(120000);
    const hostContext = await browser.newContext({ storageState: 'tests/.auth/admin.json' });
    const hostPage = await hostContext.newPage();

    const playerContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const playerPage = await playerContext.newPage();

    // A quiz starts empty in the UI and gets its questions from a CSV, so upload one directly.
    const quizTitle = `E2E_Quiz_${Date.now()}`;
    const csvContent = `Question Text,Question Type,Points,Option 1,Option 2,Option 3,Option 4,Option 5,Correct Answer,Question Media,Options Media,Resource
"Which are programming languages?",multiple answer,10,Go,HTML,Rust,CSS,,1|3,text,text,`;
    const upload = await hostContext.request.post(`${API_URL}/api/v1/quizzes/${quizTitle}/upload`, {
      multipart: {
        description: 'E2E Test Quiz',
        attachment: { name: 'e2e_quiz.csv', mimeType: 'text/csv', buffer: Buffer.from(csvContent) },
      },
    });
    expect(upload.ok()).toBeTruthy();
    const quizId = (await upload.json()).data;

    await hostPage.goto(`/admin/quiz/list-quiz/${quizId}`);
    await expect(hostPage.getByText('Which are programming languages?')).toBeVisible({ timeout: 15000 });

    await hostPage.getByRole('button', { name: 'Host Live' }).click();
    await expect(hostPage).toHaveURL(/\/admin\/arrange\//, { timeout: 15000 });

    const sessionId = new URL(hostPage.url()).pathname.split('/').pop();
    const codeText = await hostPage.locator('h3.code').textContent({ timeout: 15000 });
    const gameCode = codeText.replace(/\D/g, '');
    expect(gameCode).toHaveLength(6);

    await playerPage.goto('/join');
    await playerPage.locator('#code').fill(gameCode, { timeout: 30000 });
    await playerPage.locator('#username').fill('E2E_Player');
    await playerPage.locator('button[type=submit]').click();

    await expect(hostPage.getByText('E2E_Player')).toBeVisible({ timeout: 20000 });

    await hostPage.getByRole('button', { name: 'Start Quiz' }).click();

    // Wait for question to appear (socket delay)
    await expect(playerPage.getByText('Which are programming languages?').first()).toBeVisible({ timeout: 30000 });

    // Option order is shuffled; choose by the option text.
    await expect(playerPage.getByText('More than one answer is correct. Select all that apply.')).toBeVisible();
    const go = playerPage.getByRole('button', { name: /^[A-D]\s*Go$/ });
    const rust = playerPage.getByRole('button', { name: /^[A-D]\s*Rust$/ });
    await go.click();
    await expect(go).toHaveAttribute('aria-pressed', 'true');
    await go.click();
    await expect(go).toHaveAttribute('aria-pressed', 'false');
    await go.click();
    await rust.click();
    await expect(playerPage.getByText('Answer locked')).toHaveCount(0);
    await playerPage.getByRole('button', { name: 'Submit', exact: true }).click();

    await expect(playerPage.getByText('Answer locked')).toBeVisible({ timeout: 15000 });

    // Every player has answered the only question, so the quiz ends without the host's 'Finish Quiz'.
    await expect(hostPage).toHaveURL(/\/admin\/scoreboard/, { timeout: 30000 });
    await expect(hostPage.getByRole('heading', { name: 'Quiz Winners!' })).toBeVisible({ timeout: 15000 });
    await expect(hostPage.getByRole('region', { name: 'Top three winners podium' })).toContainText('E2E_Player');

    await expect(playerPage.getByRole('region', { name: 'Final rankings' })).toContainText('E2E_Player', { timeout: 15000 });

    const report = await hostContext.request.get(`${API_URL}/api/v1/admin/reports/${sessionId}/analysis`);
    expect(report.ok()).toBeTruthy();
    const question = (await report.json()).data[0];
    expect(question.type).toBe(3);
    expect(question.correct_answer.sort()).toEqual([1, 3]);
    expect(Object.values(question.selected_answers)[0].sort()).toEqual([1, 3]);
    await hostPage.goto(`/admin/reports/${sessionId}`);
    await expect(hostPage.getByText('Which are programming languages?').first()).toBeVisible();
    await expect(hostPage.getByText('Multiple answer').first()).toBeVisible();

    await hostContext.close();
    await playerContext.close();
  });
});
