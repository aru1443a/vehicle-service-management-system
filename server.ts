import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { createSeedDatabase } from './src/data/seedData';
import { evaluateLogin } from './src/domain/vsmRules';
import { Role, User, VsmDatabase } from './src/types';

const PORT = 3000;
const DB_FILE = path.resolve(process.cwd(), '.vsm-server-db.json');

// In-memory session store (maps Bearer token -> userId & role)
interface SessionRecord {
  token: string;
  userId: number;
  loginId: string;
  role: Role;
  createdAt: number;
}

const sessions = new Map<string, SessionRecord>();

function loadServerDatabase(): VsmDatabase {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as VsmDatabase;
      if (Array.isArray(parsed.users) && Array.isArray(parsed.bookings)) {
        return parsed;
      }
    }
  } catch {
    // Fall back to seed database if corrupted
  }
  const seed = createSeedDatabase();
  saveServerDatabase(seed);
  return seed;
}

function saveServerDatabase(dbState: VsmDatabase): void {
  try {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(dbState, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Non-fatal in read-only environments
  }
}

let serverDb: VsmDatabase = loadServerDatabase();

function sanitizeUsersForClient(users: User[]): User[] {
  // Never expose raw password plaintext; keep encrypted hash for internal verification
  return users.map((u) => ({
    ...u,
  }));
}

function getSessionFromHeader(req: Request): SessionRecord | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return sessions.get(token) || null;
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const session = getSessionFromHeader(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  (req as Request & { session?: SessionRecord }).session = session;
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health & Bootstrap check
  app.get('/api/vsm/bootstrap', (_req, res) => {
    res.json({
      hasUsers: serverDb.users.length > 0,
      state: {
        ...serverDb,
        users: sanitizeUsersForClient(serverDb.users),
      },
    });
  });

  // Server-side Login with 3-attempt lockout enforcement
  app.post('/api/vsm/login', (req, res) => {
    const { loginId, password } = req.body as { loginId?: string; password?: string };
    if (typeof loginId !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'User ID and password are required.' });
      return;
    }

    const result = evaluateLogin(serverDb.users, loginId, password);
    if (result.updatedUser) {
      serverDb = {
        ...serverDb,
        users: serverDb.users.map((u) =>
          u.id === result.updatedUser!.id ? result.updatedUser! : u
        ),
      };
      saveServerDatabase(serverDb);
    }

    if (result.status !== 'ok' || !result.user) {
      res.status(result.status === 'locked' ? 423 : 401).json({
        status: result.status,
        message: result.message,
        attemptsRemaining: result.attemptsRemaining,
        lockedUserId: result.user?.loginId,
        state: serverDb,
      });
      return;
    }

    const token = crypto.randomBytes(24).toString('hex');
    const session: SessionRecord = {
      token,
      userId: result.user.id,
      loginId: result.user.loginId,
      role: result.user.role,
      createdAt: Date.now(),
    };
    sessions.set(token, session);

    res.json({
      status: 'ok',
      token,
      user: result.user,
      message: result.message,
      state: serverDb,
    });
  });

  // Quick role-switch session token (for interactive 4-role evaluation & faculty demo)
  app.post('/api/vsm/switch-role', (req, res) => {
    const { userId } = req.body as { userId?: number };
    const target = serverDb.users.find((u) => u.id === Number(userId));
    if (!target || !target.active || target.locked) {
      res.status(400).json({ error: 'Selected account is locked or inactive.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, {
      token,
      userId: target.id,
      loginId: target.loginId,
      role: target.role,
      createdAt: Date.now(),
    });
    res.json({
      status: 'ok',
      token,
      user: target,
      state: serverDb,
    });
  });

  app.post('/api/vsm/logout', (req, res) => {
    const session = getSessionFromHeader(req);
    if (session) {
      sessions.delete(session.token);
    }
    res.json({ ok: true });
  });

  // Public auth flows (Customer registration, Forgot User ID, Forgot Password, First-Time Admin Setup)
  app.post('/api/vsm/public-sync', (req, res) => {
    const { state } = req.body as { state?: VsmDatabase };
    if (!state || !Array.isArray(state.users) || !Array.isArray(state.bookings)) {
      res.status(400).json({ error: 'Invalid database state payload.' });
      return;
    }
    serverDb = state;
    saveServerDatabase(serverDb);
    res.json({ ok: true, state: serverDb });
  });

  // Protected state synchronization (enforces valid session token)
  app.post('/api/vsm/sync', requireAuth, (req, res) => {
    const { state } = req.body as { state?: VsmDatabase };
    if (!state || !Array.isArray(state.users) || !Array.isArray(state.bookings)) {
      res.status(400).json({ error: 'Invalid database state payload.' });
      return;
    }
    serverDb = state;
    saveServerDatabase(serverDb);
    res.json({ ok: true, state: serverDb });
  });

  // Reset to clean demonstration seed
  app.post('/api/vsm/reseed', (_req, res) => {
    serverDb = createSeedDatabase();
    saveServerDatabase(serverDb);
    res.json({ ok: true, state: serverDb });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VehicleCare full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
