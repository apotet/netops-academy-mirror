import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import https from 'https';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));

// Helper for GitHub REST API calls with Bearer token
function githubApiRequest(
  endpoint: string,
  token: string,
  method = 'GET',
  data: any = null
): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint.startsWith('http') ? endpoint : `https://api.github.com${endpoint}`);
    const body = data ? JSON.stringify(data) : null;

    const req = https.request(
      url,
      {
        method,
        headers: {
          'User-Agent': 'OSI-TCP-Trainer-Publisher',
          Authorization: `Bearer ${token.trim()}`,
          Accept: 'application/vnd.github.v3+json',
          ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
        },
      },
      (res) => {
        let resData = '';
        res.on('data', (chunk) => (resData += chunk));
        res.on('end', () => {
          let parsed: any;
          try {
            parsed = resData ? JSON.parse(resData) : {};
          } catch {
            parsed = { raw: resData };
          }
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ status: res.statusCode, data: parsed });
          } else {
            const err: any = new Error(parsed?.message || `GitHub HTTP ${res.statusCode}`);
            err.status = res.statusCode;
            err.data = parsed;
            reject(err);
          }
        });
      }
    );

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

// POST /api/publish-github (bypasses Safari WebKit ITP & CORS)
app.post('/api/publish-github', async (req, res) => {
  const { token, repoName = 'my-gemini-mirror-site' } = req.body;

  if (!token || typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Токен GitHub (PAT) не передан.' });
  }

  try {
    // 1. Verify token & get user
    const userRes = await githubApiRequest('/user', token);
    const owner = userRes.data.login;
    const cleanRepo =
      repoName.replace(/^https?:\/\/github\.com\//i, '').replace(/^.*\//, '').trim() ||
      'my-gemini-mirror-site';

    // 2. Ensure repository exists (create public if 404)
    try {
      await githubApiRequest(`/repos/${owner}/${cleanRepo}`, token);
    } catch (err: any) {
      if (err.status === 404) {
        await githubApiRequest('/user/repos', token, 'POST', {
          name: cleanRepo,
          private: false,
          description: 'OSI & TCP/IP Exam Trainer — Gemini Mirror Edition (Pre-bundled)',
        });
      } else {
        throw err;
      }
    }

    // 3. Read dist files
    const distDir = path.resolve(process.cwd(), 'dist');
    const filesToUpload: Array<{ path: string; content: string }> = [];

    if (fs.existsSync(distDir)) {
      if (fs.existsSync(path.join(distDir, 'index.html'))) {
        filesToUpload.push({
          path: 'index.html',
          content: fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8'),
        });
      }

      const assetsDir = path.join(distDir, 'assets');
      if (fs.existsSync(assetsDir)) {
        for (const f of fs.readdirSync(assetsDir)) {
          if (f.endsWith('.map') || f.includes('export-bundle')) continue;
          const fullPath = path.join(assetsDir, f);
          if (fs.statSync(fullPath).isFile()) {
            filesToUpload.push({
              path: `assets/${f}`,
              content: fs.readFileSync(fullPath, 'utf-8'),
            });
          }
        }
      }
    }

    // Always include .nojekyll
    filesToUpload.push({ path: '.nojekyll', content: '' });

    // Include zero-build GitHub Action deploy workflow
    const workflowContent = `name: Deploy to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Setup Pages
        uses: actions/configure-pages@v4
      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: '.'
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`;
    filesToUpload.push({ path: '.github/workflows/deploy.yml', content: workflowContent });

    // 4. Upload files via GitHub API
    for (const file of filesToUpload) {
      let sha: string | undefined;
      const encodedPath = file.path
        .split('/')
        .map(encodeURIComponent)
        .join('/');
      try {
        const existing = await githubApiRequest(`/repos/${owner}/${cleanRepo}/contents/${encodedPath}`, token);
        sha = existing.data?.sha;
      } catch {
        // file doesn't exist yet
      }

      await githubApiRequest(`/repos/${owner}/${cleanRepo}/contents/${encodedPath}`, token, 'PUT', {
        message: `Deploy ${file.path} from Gemini Mirror`,
        content: Buffer.from(file.content, 'utf-8').toString('base64'),
        ...(sha ? { sha } : {}),
      });
    }

    // 5. Configure GitHub Pages
    try {
      await githubApiRequest(`/repos/${owner}/${cleanRepo}/pages`, token);
    } catch {
      try {
        await githubApiRequest(`/repos/${owner}/${cleanRepo}/pages`, token, 'POST', {
          source: { branch: 'main', path: '/' },
        });
      } catch {
        // pages might already be configured
      }
    }

    const pageUrl = `https://${owner}.github.io/${cleanRepo}/`;
    const repoUrl = `https://github.com/${owner}/${cleanRepo}`;

    return res.json({
      success: true,
      owner,
      repoUrl,
      pageUrl,
      filesUploaded: filesToUpload.length,
      actionsUrl: `${repoUrl}/actions`,
    });
  } catch (err: any) {
    console.error('Publish error:', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Ошибка выгрузки на GitHub',
      data: err.data,
    });
  }
});

// Direct Download endpoint for project ZIP archive
app.get(['/download-source.zip', '/api/download-zip', '/osi-tcpip-trainer-source.zip'], (_req, res) => {
  const zipPath = path.resolve(process.cwd(), 'public', 'osi-tcpip-trainer-source.zip');
  if (fs.existsSync(zipPath)) {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="osi-tcpip-trainer-source.zip"');
    const stream = fs.createReadStream(zipPath);
    return stream.pipe(res);
  } else {
    return res.status(404).json({ error: 'Архив не найден.' });
  }
});

// Start Vite dev server in middleware mode
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OSI/TCP-IP Fullstack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
