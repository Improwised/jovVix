import { test as setup, request } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// Helper function for service readiness
async function waitForService(request, url, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await request.get(url, { headers: { 'Accept': 'application/json' } });
      // console.log(`Checking ${url}, status: ${res.status()}`);
      if (res.ok() || res.status() === 404 || res.status() === 400) return; // Accept 200, 404, or 400 as service responding
    } catch (e) {
      // console.log(`Checking ${url}, error: ${e.message}`);
      // Ignore connection errors
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Service at ${url} did not become ready in ${timeout}ms`);
}

setup('authenticate', async ({ browser }) => {
  setup.setTimeout(120000);

  const kratosUrl = process.env.KRATOS_PUBLIC_URL || 'http://127.0.0.1:4433';
  const apiUrl = process.env.BASE_URL || 'http://127.0.0.1:3000';
  // frontendUrl not needed for API flow

  // console.log(`Global Setup: Using Kratos at ${kratosUrl}, API at ${apiUrl}`);

  // console.log('Global Setup: Starting Kratos Login (Reference Implementation)...');

  // Use a new request context (no browser overhead)
  const apiContext = await request.newContext({
    baseURL: kratosUrl
  });

  // Wait for Kratos readiness
  // console.log('Global Setup: Waiting for Kratos readiness...');
  await waitForService(apiContext, '/self-service/login/browser'); // Wait for root endpoint

  // Start a Kratos browser flow ('login' or 'registration') and submit it as JSON.
  const submitFlow = async (flow, data) => {
    const initResponse = await apiContext.get(`/self-service/${flow}/browser?refresh=true`, {
      headers: { 'Accept': 'application/json' }
    });
    if (!initResponse.ok()) {
      throw new Error(`Failed to initialize ${flow} flow: ${initResponse.status()}`);
    }

    const flowData = await initResponse.json();
    const csrfNode = flowData.ui.nodes.find(n => n.attributes.name === 'csrf_token');
    if (!csrfNode) {
      throw new Error('CSRF token not found in Kratos response');
    }
    const csrfToken = csrfNode.attributes.value;
    const state = await apiContext.storageState();
    const csrfCookie = state.cookies.find(c => c.name.startsWith('csrf_token_'));

    return apiContext.post(flowData.ui.action, {
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        'Cookie': `${csrfCookie.name}=${csrfCookie.value}`
      },
      data: { ...data, method: 'password', csrf_token: csrfToken }
    });
  };

  try {
    const email = process.env.TEST_USERNAME || 'xasoj88044@daikoa.com';
    const password = process.env.TEST_PASSWORD || 'p;iuli3#%c(';

    // 1. Log in. On a fresh stack the account doesn't exist yet (400), so register it.
    let loginResponse = await submitFlow('login', { password_identifier: email, password });
    if (loginResponse.status() === 400) {
      loginResponse = await submitFlow('registration', {
        password,
        traits: { email, name: { first: 'E2E', last: 'Admin' } }
      });
    }

    if (!loginResponse.ok()) {
      const errorText = await loginResponse.text();
      console.error('Login Failed Response:', errorText);
      throw new Error(`Login submission failed: ${loginResponse.status()}`);
    }

    const loginResult = await loginResponse.json();

    // 2. Capture Cookies
    const state = await apiContext.storageState();
    
    // Verify we captured the session cookie
    const sessionCookie = state.cookies.find(c => c.name.includes('ory_kratos_session'));
    if (!sessionCookie) {
         console.warn('Warning: ory_kratos_session cookie not found in storage state.');
         if (loginResult.session_token) {
             // console.log('Using session_token from response body as cookie.');
             state.cookies.push({
                 name: 'ory_kratos_session',
                 value: loginResult.session_token,
                 domain: '127.0.0.1',
                 path: '/',
                 expires: -1,
                 httpOnly: true,
                 secure: false,
                 sameSite: 'Lax'
             });
         }
    } else {
        // console.log('Session cookie captured successfully.');
    }

    // 4. Patch Cookies for HTTP Testing
    state.cookies = state.cookies.map(c => {
        c.secure = false;
        c.sameSite = 'Lax';
        return c;
    });

    // 5. Save to file
    const authDir = 'tests/.auth';
    if (!fs.existsSync(authDir)){
        fs.mkdirSync(authDir, { recursive: true });
    }
    
    fs.writeFileSync(path.join(authDir, 'admin.json'), JSON.stringify(state, null, 2));
    // console.log('Global Setup: Auth state saved to tests/.auth/admin.json');

    // 6. Now create test data: quiz, session, code
    // console.log('Global Setup: Creating test data (quiz, session, code)...');

    // Wait for API readiness
    // console.log('Global Setup: Waiting for API readiness...');
    const tempApiContext = await request.newContext();
    await waitForService(tempApiContext, '/');
    await tempApiContext.dispose();

    // Create a new request context for API calls
    const adminApiContext = await request.newContext({
      storageState: path.join(authDir, 'admin.json'),
      baseURL: apiUrl
    });

    // The API creates its user row here; the browser calls it after login or registration.
    const authRes = await adminApiContext.get('/api/v1/kratos/auth', { maxRedirects: 0 });
    if (authRes.status() >= 400) throw new Error(`API session failed: ${authRes.status()}`);

    // Create Quiz
    const quizTitle = `TestQuiz_${Date.now()}`;
    const csvContent = `Question Text,Question Type,Points,Option 1,Option 2,Option 3,Option 4,Option 5,Correct Answer,Question Media,Options Media,Resource
"What is 2+2?",single answer,10,1,2,3,4,,4,text,text,
"Is the sky blue?",single answer,5,Yes,No,,,,1,text,text,`;

    const buffer = Buffer.from(csvContent);

    const response = await adminApiContext.post(`/api/v1/quizzes/${quizTitle}/upload`, {
      multipart: {
        description: 'Test Quiz for Automated Tests',
        attachment: {
          name: `test_${Date.now()}.csv`,
          mimeType: 'text/csv',
          buffer: buffer
        }
      }
    });

    if (!response.ok()) {
      throw new Error(`Failed to create test quiz: ${response.status()}`);
    }

    const quizIdRes = await response.json();
    const quizId = quizIdRes.data || quizIdRes;

    // Create Demo Session
    const sessionRes = await adminApiContext.post(`/api/v1/quizzes/${quizId}/demo_session`);
    if (!sessionRes.ok()) throw new Error('Failed to create session');
    const sessionData = await sessionRes.json();
    const sessionId = sessionData.data;

    // Activate the session by opening its lobby, then read the invitation code it shows.
    const hostContext = await browser.newContext({
      storageState: path.join(authDir, 'admin.json')
    });
    const page = await hostContext.newPage();

    const frontendUrl = process.env.FRONTEND_URL || 'http://127.0.0.1:5000';
    await page.goto(`${frontendUrl}/admin/arrange/${sessionId}`);

    const code = (await page.locator('h3.code').textContent({ timeout: 30000 })).replace(/\D/g, '');
    if (code.length !== 6) {
      throw new Error(`Failed to read the invitation code from the lobby: "${code}"`);
    }

    // Save Test Data
    const testDataDir = 'tests/.test-data';
    if (!fs.existsSync(testDataDir)){
        fs.mkdirSync(testDataDir, { recursive: true });
    }
    const testData = { quizId, quizTitle, sessionId, code };
    fs.writeFileSync(path.join(testDataDir, 'shared.json'), JSON.stringify(testData, null, 2));
    // console.log('Global Setup: Test data saved to tests/.test-data/shared.json');

    await hostContext.close();
    await adminApiContext.dispose();

  } catch (error) {
    console.error('Global Setup: Fatal Error during login or test data creation', error);
    throw error;
  }
});
