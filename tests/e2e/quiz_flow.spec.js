import { test, expect } from '../fixtures';

const API_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';

test.describe('Full Quiz Lifecycle - Creator to Player', () => {

  test('Complete Quiz Creation to Leaderboard', async ({ browser }) => {
    test.setTimeout(120000);
    const hostContext = await browser.newContext({ storageState: 'tests/.auth/admin.json' });
    const hostPage = await hostContext.newPage();

    const playerContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const playerPage = await playerContext.newPage();

    // A quiz starts empty in the UI and gets its questions from a CSV, so upload one directly.
    const quizTitle = `E2E_Quiz_${Date.now()}`;
    const csvContent = `Question Text,Question Type,Points,Option 1,Option 2,Option 3,Option 4,Option 5,Correct Answer,Question Media,Options Media,Resource
"What is 1+1?",single answer,10,2,3,4,5,,1,text,text,`;
    const upload = await hostContext.request.post(`${API_URL}/api/v1/quizzes/${quizTitle}/upload`, {
      multipart: {
        description: 'E2E Test Quiz',
        attachment: { name: 'e2e_quiz.csv', mimeType: 'text/csv', buffer: Buffer.from(csvContent) },
      },
    });
    expect(upload.ok()).toBeTruthy();
    const quizId = (await upload.json()).data;

    await hostPage.goto(`/admin/quiz/list-quiz/${quizId}`);
    await expect(hostPage.getByText('What is 1+1?')).toBeVisible({ timeout: 15000 });

    await hostPage.getByRole('button', { name: 'Host Live' }).click();
    await expect(hostPage).toHaveURL(/\/admin\/arrange\//, { timeout: 15000 });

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
    await expect(playerPage.getByText('What is 1+1?').first()).toBeVisible({ timeout: 30000 });

    // Option buttons read "<letter> <value>" in shuffled order; the correct answer is 2.
    await playerPage.getByRole('button', { name: /^[A-D]\s*2$/ }).click();

    await expect(playerPage.getByText('Answer locked')).toBeVisible({ timeout: 15000 });

    // Every player has answered the only question, so the quiz ends without the host's 'Finish Quiz'.
    await expect(hostPage).toHaveURL(/\/admin\/scoreboard/, { timeout: 30000 });
    await expect(hostPage.getByRole('heading', { name: 'Quiz Winners!' })).toBeVisible({ timeout: 15000 });
    await expect(hostPage.getByRole('region', { name: 'Top three winners podium' })).toContainText('E2E_Player');

    await expect(playerPage.getByRole('region', { name: 'Final rankings' })).toContainText('E2E_Player', { timeout: 15000 });

    await hostContext.close();
    await playerContext.close();
  });
});
