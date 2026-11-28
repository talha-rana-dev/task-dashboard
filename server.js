const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;

const db = new Database(process.env.DB_PATH || path.join(__dirname, 'tasks.db'));
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);

const STATUS = ['todo', 'in_progress', 'done'];
const PRIORITY = ['low', 'medium', 'high'];

app.use(helmet());
app.use(cors({ origin: false }));
app.use(express.json({ limit: '10kb' }));
app.use('/api', rateLimit({ windowMs: 60_000, max: 120 }));
app.use(express.static(path.join(__dirname, 'public')));

function validate(body, partial = false) {
    const out = {};
    if (!partial || body.title !== undefined) {
        const t = typeof body.title === 'string' ? body.title.trim() : '';
        if (!t || t.length > 120) return { error: 'Title is required (max 120 characters).' };
        out.title = t;
    }
    if (body.description !== undefined) {
        if (typeof body.description !== 'string' || body.description.length > 1000)
            return { error: 'Description must be text (max 1000 characters).' };
        out.description = body.description.trim();
    }
    if (body.status !== undefined) {
        if (!STATUS.includes(body.status)) return { error: 'Invalid status.' };
        out.status = body.status;
    }
    if (body.priority !== undefined) {
        if (!PRIORITY.includes(body.priority)) return { error: 'Invalid priority.' };
        out.priority = body.priority;
    }
    return { data: out };
}

const parseId = (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid task id.' });
    req.id = id;
    next();
};

// READ all (optional ?status=)
app.get('/api/tasks', (req, res) => {
    const { status } = req.query;
    if (status && !STATUS.includes(status)) return res.status(400).json({ error: 'Invalid status filter.' });
    const rows = status
        ? db.prepare('SELECT * FROM tasks WHERE status = ? ORDER BY id DESC').all(status)
        : db.prepare('SELECT * FROM tasks ORDER BY id DESC').all();
    res.json(rows);
});

// READ one
app.get('/api/tasks/:id', parseId, (req, res) => {
    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.id);
    if (!row) return res.status(404).json({ error: 'Task not found.' });
    res.json(row);
});

// CREATE
app.post('/api/tasks', (req, res) => {
    const { data, error } = validate(req.body || {});
    if (error) return res.status(400).json({ error });
    const info = db
        .prepare('INSERT INTO tasks (title, description, status, priority) VALUES (@title, @description, @status, @priority)')
        .run({ description: '', status: 'todo', priority: 'medium', ...data });
    res.status(201).json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
});

// UPDATE
app.put('/api/tasks/:id', parseId, (req, res) => {
    const { data, error } = validate(req.body || {}, true);
    if (error) return res.status(400).json({ error });
    const keys = Object.keys(data);
    if (!keys.length) return res.status(400).json({ error: 'Nothing to update.' });
    const sets = keys.map(k => `${k} = @${k}`).join(', ');
    const info = db
        .prepare(`UPDATE tasks SET ${sets}, updated_at = CURRENT_TIMESTAMP WHERE id = @id`)
        .run({ ...data, id: req.id });
    if (!info.changes) return res.status(404).json({ error: 'Task not found.' });
    res.json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.id));
});

// DELETE
app.delete('/api/tasks/:id', parseId, (req, res) => {
    const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(req.id);
    if (!info.changes) return res.status(404).json({ error: 'Task not found.' });
    res.status(204).end();
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    console.error(err);
    res.status(500).json({ error: 'Server error.' });
});

app.listen(PORT, () => console.log(`Task dashboard running at http://localhost:${PORT}`));