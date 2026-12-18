const $ = id => document.getElementById(id);

const form = $('setup');
let fields = [...form.querySelectorAll('[data-path]')];
const services = ['login', 'friend', 'logger'];

let config;
let defaults;
let addresses;
let running;
let savedConfig;
let busy = false;

function getPath(path) {
    return path.split('.').reduce((value, key) => value[key], config);
}

function setPath(path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    keys.reduce((target, key) => target[key], config)[last] = value;
}

function getType() {
    const enabled = services.filter(name => config[name].enabled).length;

    if (enabled === 0 && !config.easyStartup) {
        return 'solo';
    } else if (enabled === services.length && config.db.backend === 'mysql') {
        return 'multi';
    } else if (enabled === services.length && config.easyStartup) {
        return 'hosted';
    }

    return 'custom';
}

function setType(type) {
    for (const name of services) {
        config[name].enabled = type !== 'solo';
        config[name].host = 'localhost';
    }

    config.easyStartup = type !== 'solo';
    config.db.backend = type === 'multi' ? 'mysql' : 'sqlite';
    config.website.registration = type === 'solo';
    setDeveloper(type === 'solo');

    if (type === 'multi' && config.db.user === defaults.db.user && config.db.pass === defaults.db.pass) {
        config.db.user = 'lostcity';
        config.db.pass = '';
    }
}

function setDeveloper(enabled) {
    config.node.production = !enabled;
    config.node.debug = enabled;
}

function playUrl(host) {
    const port = config.web.port === 80 ? '' : `:${config.web.port}`;
    return `http://${host}${port}/rs2.cgi`;
}

function renderSummary(type) {
    const rows = [
        ['For', { solo: 'Playing alone', hosted: 'Playing with others', multi: 'A network of worlds', custom: 'Custom' }[type]],
        ['Passwords', config.login.enabled ? 'Checked' : 'Not checked'],
        ['Membership', config.node.members ? 'Members' : 'Free to play'],
        ['Experience', `${config.node.xpRate ?? '?'}x`],
        ['Player limit', config.node.maxConnected ?? '?'],
        ['Admin commands', config.node.production ? 'Staff only' : 'Everyone']
    ];

    $('summary').replaceChildren(
        ...rows.flatMap(([name, value]) => {
            const dt = document.createElement('dt');
            const dd = document.createElement('dd');
            dt.textContent = name;
            dd.textContent = value;
            return [dt, dd];
        })
    );
}

function render() {
    const type = getType();

    for (const input of fields) {
        const value = getPath(input.dataset.path);

        if (input.type === 'checkbox') {
            input.checked = value;
        } else if (input !== document.activeElement) {
            input.value = value ?? '';
        }
    }

    for (const [name, value] of [
        ['type', type],
        ['services', config.easyStartup ? 'here' : 'elsewhere'],
        ['members', String(config.node.members)],
        ['xp', String(config.node.xpRate)]
    ]) {
        for (const input of form.elements[name]) {
            input.checked = input.value === value;
        }
    }

    $('type-custom').hidden = type !== 'custom';
    $('multi').hidden = type !== 'multi';
    $('services-host').hidden = config.easyStartup;
    $('database').hidden = !config.easyStartup;
    $('developer').checked = !config.node.production;
    $('custom-content').checked = !config.build.verify;

    const rate = config.node.xpRate ?? 0;
    $('xp-fill').style.width = rate > 0 ? `${Math.min(100, (Math.log2(Math.max(rate, 1)) / Math.log2(100)) * 90 + 10)}%` : '0%';
    $('xp-amount').textContent = `${(25 * rate).toLocaleString()} XP`;

    $('address-local').textContent = playUrl('localhost');
    $('address-lan').textContent = addresses.length > 0 ? addresses.map(playUrl).join('\n') : 'No network connection was found.';
    $('address-port').textContent = config.web.port ?? '?';

    renderSummary(type);

    const changed = JSON.stringify(config) !== savedConfig;
    $('start').hidden = running;
    $('save').classList.toggle('primary', running);
    $('save').disabled = busy || (running && !changed);
    $('start').disabled = busy;
}

function setMessage(text, kind = '') {
    $('message').textContent = text;
    $('message').className = `message ${kind}`;
}

function clearErrors() {
    for (const error of form.querySelectorAll('.field-error')) {
        error.remove();
    }

    for (const input of form.querySelectorAll('[aria-invalid]')) {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
    }
}

function showErrors(errors) {
    let first = null;

    for (const input of fields) {
        const text = errors[input.dataset.path];
        if (!text) {
            continue;
        }

        const error = document.createElement('p');
        error.className = 'field-error';
        error.id = `${input.id}-error`;
        error.textContent = text;
        input.after(error);
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);

        if (!first && !input.closest('[hidden]')) {
            first = input;
        }
    }

    if (first) {
        const details = first.closest('details');
        if (details) {
            details.open = true;
        }
        first.focus();
    }

    setMessage('Some settings need fixing before they can be saved.', 'error');
}

async function request(method, url, body) {
    let response;
    try {
        response = await fetch(url, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
    } catch {
        throw new Error('The setup program is not responding. Check that it is still running, then reload this page.');
    }

    const data = await response.json();
    if (!response.ok && !data.errors) {
        throw new Error(data.error || data.message || 'Something went wrong.');
    }

    return data;
}

async function save() {
    clearErrors();

    const empty = fields.filter(input => input.type === 'number' && getPath(input.dataset.path) === null);
    if (empty.length > 0) {
        showErrors(Object.fromEntries(empty.map(input => [input.dataset.path, 'Enter a number.'])));
        return false;
    }

    setMessage(config.easyStartup ? 'Saving and preparing the database...' : 'Saving...');

    const data = await request('PUT', '/setup/config', config);
    if (data.errors) {
        showErrors(data.errors);
        return false;
    }

    config = data.config;
    savedConfig = JSON.stringify(config);
    setMessage(running ? 'Saved. Restart the world to use the new settings.' : 'Saved.', 'ok');
    return true;
}

async function run(action) {
    if (busy) {
        return;
    }

    busy = true;
    render();
    form.setAttribute('aria-busy', 'true');

    try {
        await action();
    } catch (err) {
        setMessage(err.message, 'error');
    }

    busy = false;
    form.removeAttribute('aria-busy');
    render();
}

async function checkStarted(url) {
    if (new URL(url).origin !== location.origin) {
        // a different port can not be read from here, but any answer means the world is up
        await fetch(`${url}/status`, { mode: 'no-cors' });
        return true;
    }

    const response = await fetch(`${url}/config`);
    const data = await response.json();
    if (data.startError) {
        location.reload();
        return false;
    }

    return data.running;
}

async function start() {
    if (!(await save())) {
        return;
    }

    await request('POST', '/setup/start');

    form.hidden = true;
    $('starting').hidden = false;
    scrollTo(0, 0);

    const url = `http://${location.hostname}:${config.web.managementPort}/setup`;
    let started = false;

    while (!started) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        started = await checkStarted(url).catch(() => false);
    }

    $('starting-title').textContent = 'Your world is ready';
    $('starting-text').textContent = 'Keep the terminal window open while you play. Closing it stops the world.';
    $('starting-progress').hidden = true;
    $('play').href = playUrl(location.hostname);
    $('play').hidden = false;
    $('settings').href = url;
    $('settings').hidden = false;
    $('play').focus();
}

form.addEventListener('input', event => {
    const input = event.target;

    if (input.dataset.path) {
        let value = input.value;
        if (input.type === 'checkbox') {
            value = input.checked;
        } else if (input.type === 'number') {
            if (input.max !== '' && Number(input.value) > Number(input.max)) {
                input.value = input.max;
            }
            value = input.value === '' ? null : Number(input.value);
        }

        for (const path of [input.dataset.path, ...(input.dataset.also?.split(' ') ?? [])]) {
            setPath(path, value);
        }
    } else if (input.name === 'type') {
        setType(input.value);
    } else if (input.name === 'services') {
        config.easyStartup = input.value === 'here';
        for (const name of services) {
            config[name].host = config.easyStartup ? 'localhost' : '';
        }
    } else if (input.name === 'members') {
        config.node.members = input.value === 'true';
    } else if (input.name === 'xp') {
        config.node.xpRate = Number(input.value);
    } else if (input.id === 'developer') {
        setDeveloper(input.checked);
    } else if (input.id === 'custom-content') {
        config.build.verify = !input.checked;
    }

    clearErrors();
    setMessage('');
    $('test-result').textContent = '';
    render();
});

form.addEventListener('change', event => {
    const input = event.target;

    if (input.type === 'number' && input.value !== '' && input.min !== '' && Number(input.value) < Number(input.min)) {
        input.value = input.min;
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }
});

form.addEventListener('submit', event => {
    event.preventDefault();
    run(save);
});

$('start').addEventListener('click', () => run(start));

$('reset').addEventListener('click', () => {
    config = structuredClone(defaults);
    clearErrors();
    setMessage('Everything is back to defaults. Nothing changes until you save.');
    render();
});

$('test-database').addEventListener('click', async () => {
    const result = $('test-result');
    result.className = '';
    result.textContent = 'Connecting...';

    try {
        const { ok, message } = await request('POST', '/setup/test-database', config.db);
        result.className = ok ? 'ok' : 'error';
        result.textContent = message;
    } catch (err) {
        result.className = 'error';
        result.textContent = err.message;
    }
});

async function load() {
    try {
        const data = await request('GET', '/setup/config');
        config = data.config;
        defaults = data.defaults;
        addresses = data.addresses;
        running = data.running;
        savedConfig = JSON.stringify(config);

        // engine versions do not all have the same settings
        for (const input of fields.filter(input => getPath(input.dataset.path) === undefined)) {
            input.closest('.field').remove();
        }
        fields = fields.filter(input => input.isConnected);

        if (data.startError) {
            $('start-error').hidden = false;
            $('start-error').querySelector('pre').textContent = data.startError;
        }

        render();
        form.hidden = false;

        if (data.startError) {
            $('start-error').focus();
        }
    } catch (err) {
        $('load-error').textContent = err.message;
        $('load-error').hidden = false;
    }
}

load();
