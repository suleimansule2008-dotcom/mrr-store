const express = require('express'), fs = require('fs'), path = require('path');
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
const { PAYSTACK_SECRET_KEY: SECRET, PAYSTACK_PUBLIC_KEY: PUBLIC, ADMIN_KEY: ADMIN } = process.env;

const PRODUCTS = [
    { id: 1, name: 'Oversized Linen Shirt', cat: 'Clothing', price: 18500, c: ['#1b2a6b', '#4a63c9'] },
    { id: 2, name: 'Tailored Cargo Trousers', cat: 'Clothing', price: 24000, c: ['#2f3a2a', '#7c8f5e'] },
    { id: 3, name: 'Agbada-Cut Kaftan', cat: 'Clothing', price: 42000, c: ['#6b1b3a', '#d4577e'] },
    { id: 4, name: 'Court Leather Sneakers', cat: 'Shoes', price: 35000, c: ['#e9e6df', '#b8b2a4'] },
    { id: 5, name: 'Suede Loafers', cat: 'Shoes', price: 38500, c: ['#5a3a1e', '#a8763f'] },
    { id: 6, name: 'Chunky Trail Boots', cat: 'Shoes', price: 46000, c: ['#161616', '#4a4a4a'] },
    { id: 7, name: 'Structured Snapback Cap', cat: 'Accessories', price: 8500, c: ['#f2b01e', '#f7d77a'] },
    { id: 8, name: 'Woven Leather Belt', cat: 'Accessories', price: 12000, c: ['#3b2412', '#8c5a2e'] },
    { id: 9, name: 'Canvas Weekender Bag', cat: 'Accessories', price: 29000, c: ['#1b4a52', '#5fa3ad'] },
];

const DB = path.join(__dirname, 'data.json');
const load = () => { try { return JSON.parse(fs.readFileSync(DB)); } catch { return { orders: [], messages: [] }; } };
const save = d => fs.writeFileSync(DB, JSON.stringify(d, null, 2));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const totalOf = items => items.reduce((t, i) => {
    const p = PRODUCTS.find(p => p.id === i.id);
    return p ? t + p.price * Math.max(1, Math.min(20, i.qty | 0)) : t;
}, 0);

app.get('/api/products', (req, res) => res.json({ key: PUBLIC, products: PRODUCTS }));

app.post('/api/messages', (req, res) => {
    const { name, email, message } = req.body || {};
    if (!name || !email || !message) return res.status(400).json({ error: 'Fill in all fields.' });
    const d = load();
    d.messages.unshift({ name, email, message: String(message).slice(0, 2000), at: new Date().toISOString() });
    save(d);
    res.json({ ok: true });
});

app.post('/api/orders', async (req, res) => {
    try {
        const { reference, items, customer } = req.body || {};
        if (!reference || !Array.isArray(items) || !customer) return res.status(400).json({ error: 'Bad request.' });
        const d = load();
        if (d.orders.some(o => o.reference === reference)) return res.json({ ok: true });
        const r = await fetch('https://api.paystack.co/transaction/verify/' + encodeURIComponent(reference),
            { headers: { Authorization: 'Bearer ' + SECRET } });
        const v = (await r.json()).data || {};
        const expected = totalOf(items) * 100;
        const status = v.status === 'success' && v.amount === expected && v.currency === 'NGN' ? 'paid' : 'check-manually';
        d.orders.unshift({ reference, items, customer, total: expected / 100, status, at: new Date().toISOString() });
        save(d);
        res.json({ ok: status === 'paid' });
    } catch (e) { res.status(500).json({ error: 'Could not confirm payment. Keep your reference and contact us.' }); }
});

app.get('/admin', (req, res) => {
    if (!ADMIN || req.query.key !== ADMIN) return res.status(401).send('Unauthorized');
    const { orders, messages } = load();
    const name = id => (PRODUCTS.find(p => p.id === id) || {}).name || id;
    res.send(`<meta name=viewport content="width=device-width"><body style="font:15px system-ui;max-width:860px;margin:2rem auto;padding:0 1rem">
<h1>Messages (${messages.length})</h1>${messages.map(m => `<p><b>${esc(m.name)}</b> &lt;${esc(m.email)}&gt; <small>${m.at}</small><br>${esc(m.message)}</p>`).join('') || '<p>None yet.</p>'}
<h1>Orders (${orders.length})</h1>${orders.map(o => `<p><b>₦${o.total.toLocaleString()}</b> · ${o.status} · ${esc(o.customer.name)}, ${esc(o.customer.phone)}, ${esc(o.customer.address)}<br>${o.items.map(i => esc(name(i.id)) + ' × ' + (i.qty | 0)).join(', ')}<br><small>${esc(o.reference)} · ${o.at}</small></p>`).join('') || '<p>None yet.</p>'}`);
});

app.listen(process.env.PORT || 3000, () => console.log('Mr R store running'));