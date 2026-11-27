const API = '/api/tasks';
const $ = s => document.querySelector(s);
const LABEL = { todo: 'To do', in_progress: 'In progress', done: 'Done' };
const NEXT = { todo: 'in_progress', in_progress: 'done', done: 'todo' };

let tasks = [];
let filter = 'all';
let editingId = null;

async function api(path = '', options = {}) {
    const res = await fetch(API + path, {
        headers: { 'Content-Type': 'application/json' },
        ...options
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Request failed');
    }
    return res.status === 204 ? null : res.json();
}

function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 2500);
}

async function loadTasks() {
    try {
        tasks = await api();
        render();
    } catch (e) { toast(e.message); }
}

function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    children.forEach(c => node.append(c));
    return node;
}

function render() {
    const counts = { todo: 0, in_progress: 0, done: 0 };
    tasks.forEach(t => counts[t.status]++);
    $('#stats').replaceChildren(
        el('span', { textContent: `Total ${tasks.length}` }),
        el('span', { textContent: `To do ${counts.todo}` }),
        el('span', { textContent: `In progress ${counts.in_progress}` }),
        el('span', { textContent: `Done ${counts.done}` })
    );

    const visible = filter === 'all' ? tasks : tasks.filter(t => t.status === filter);
    $('#empty').hidden = visible.length > 0;

    $('#list').replaceChildren(...visible.map(t => {
        const li = el('li', { className: `task ${t.priority} ${t.status}` });
        li.append(el('h3', { textContent: t.title }));
        if (t.description) li.append(el('p', { textContent: t.description }));
        li.append(el('div', { className: 'meta' },
            el('span', { className: 'badge', textContent: LABEL[t.status] }),
            el('span', { className: 'badge', textContent: `${t.priority} priority` })
        ));
        const actions = el('div', { className: 'actions' });
        const next = el('button', { className: 'btn sm', textContent: `Mark ${LABEL[NEXT[t.status]]}` });
        next.addEventListener('click', () => updateTask(t.id, { status: NEXT[t.status] }, 'Status updated'));
        const edit = el('button', { className: 'btn sm', textContent: 'Edit' });
        edit.addEventListener('click', () => startEdit(t));
        const del = el('button', { className: 'btn sm danger', textContent: 'Delete' });
        del.addEventListener('click', () => deleteTask(t.id));
        actions.append(next, edit, del);
        li.append(actions);
        return li;
    }));
}

async function createTask(body) {
    try {
        await api('', { method: 'POST', body: JSON.stringify(body) });
        toast('Task added');
        await loadTasks();
        return true;
    } catch (e) { toast(e.message); return false; }
}

async function updateTask(id, body, msg = 'Task updated') {
    try {
        await api(`/${id}`, { method: 'PUT', body: JSON.stringify(body) });
        toast(msg);
        await loadTasks();
        return true;
    } catch (e) { toast(e.message); return false; }
}

async function deleteTask(id) {
    if (!confirm('Delete this task?')) return;
    try {
        await api(`/${id}`, { method: 'DELETE' });
        if (editingId === id) resetForm();
        toast('Task deleted');
        await loadTasks();
    } catch (e) { toast(e.message); }
}

function startEdit(t) {
    editingId = t.id;
    $('#title').value = t.title;
    $('#description').value = t.description;
    $('#priority').value = t.priority;
    $('#status').value = t.status;
    $('#formTitle').textContent = 'Edit task';
    $('#saveBtn').textContent = 'Save changes';
    $('#cancelBtn').hidden = false;
    $('#title').focus();
}

function resetForm() {
    editingId = null;
    $('#taskForm').reset();
    $('#formTitle').textContent = 'New task';
    $('#saveBtn').textContent = 'Add task';
    $('#cancelBtn').hidden = true;
}

$('#taskForm').addEventListener('submit', async e => {
    e.preventDefault();
    const body = {
        title: $('#title').value.trim(),
        description: $('#description').value.trim(),
        priority: $('#priority').value,
        status: $('#status').value
    };
    if (!body.title) { toast('Title is required'); return; }
    const ok = editingId ? await updateTask(editingId, body) : await createTask(body);
    if (ok) resetForm();
});

$('#cancelBtn').addEventListener('click', resetForm);

$('#filters').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filter = chip.dataset.filter;
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === chip));
    render();
});

loadTasks();