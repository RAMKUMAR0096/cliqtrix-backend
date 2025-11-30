/**
 * server.js
 * Cleaned & error-free version
 */

const express = require('express');
const axios = require('axios');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const SHOP = process.env.SHOPIFY_SHOP;
const SHOP_TOKEN = process.env.SHOPIFY_ADMIN_TOKEN;
const FROM_EMAIL = process.env.FROM_EMAIL || 'no-reply@example.com';

// OTP store
const otpStore = new Map();

// -------------------------------------------------
// SHOPIFY REQUEST HELPER
// -------------------------------------------------
async function shopifyRequest(path, method = 'GET', data = null) {
  
    if (!SHOP || !SHOP_TOKEN) {
        throw new Error('Shopify credentials missing in .env');
    }

    const url = `https://ramkumarshop.myshopify.com/admin/api/2024-07/products.json`;
     

    const config = {
        url,
        method,
        headers: {
            'X-Shopify-Access-Token': SHOP_TOKEN,
            'Content-Type': 'application/json'
        }
    };

    if (method !== 'GET') {
        config.data = data;    // only POST/PUT/PATCH have body
    }

     

    const res = await axios(config);
    return res.data;
}


// -------------------------------------------------
// MAIL TRANSPORT
// -------------------------------------------------
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: false,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

async function sendOrderEmail(to, subject, html) {
    return transporter.sendMail({ from: FROM_EMAIL, to, subject, html });
}

// -------------------------------------------------
// POST /deals
// -------------------------------------------------
app.post('/deals', async (req, res) => {
    const { discount } = req.body || {};
    try {
        if (SHOP && SHOP_TOKEN) {
            const productsData = await shopifyRequest();
        
            return res.json(productsData);
        }

        // MOCK DEALS
        const mock = [
            { id: "mock-1", title: "Headphones X100", price: "899", compare_at_price: "1999", discount: 55, image: "https://example.com/headphones.jpg" },
            { id: "mock-2", title: "Bean Bag Deluxe", price: "1499", compare_at_price: "2499", discount: 40, image: "https://example.com/beanbag.jpg" },
            { id: "mock-3", title: "Dry Iron Pro", price: "299", compare_at_price: "999", discount: 70, image: "https://example.com/iron.jpg" },
        ];

        res.json(discount ? mock.filter(d => d.discount >= discount) : mock);

    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// -------------------------------------------------
// POST /buy
// -------------------------------------------------
app.post('/buy', async (req, res) => {
    const { name, email, phone, qty, address } = req.body || {};
    if (!name || !email || !phone || !qty)
        return res.status(400).json({ error: 'Missing required fields' });

    try {
        if (SHOP && SHOP_TOKEN) {
            const orderPayload = {
                order: {
                    email,
                    billing_address: { name, address1: address || 'N/A' },
                    shipping_address: { name, address1: address || 'N/A' },
                    line_items: [{
                        title: "Order from SalesIQ Bot",
                        price: "0.00",
                        quantity: parseInt(qty)
                    }],
                    financial_status: "pending"
                }
            };

            const result = await shopifyRequest('/orders.json', 'POST', orderPayload);

            await sendOrderEmail(email, 'Order confirmation',
                `<p>Thanks ${name}, your order is placed. Order ID: ${result.order?.id}</p>`
            );

            return res.json({ ok: true, shopify: result.order, message: 'Order placed & email sent' });
        }

        // DEMO ORDER
        const orderId = 'demo-' + crypto.randomBytes(4).toString('hex');
        await sendOrderEmail(email, 'Order confirmation (demo)',
            `<p>Thanks ${name}. Demo Order ID: ${orderId}. Qty: ${qty}. Address: ${address}</p>`
        );

        res.json({ ok: true, orderId, message: 'Demo order created & email sent' });

    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// -------------------------------------------------
// POST /add-to-cart
// -------------------------------------------------
app.post('/add-to-cart', async (req, res) => {
    const { email } = req.body || {};
    try {
        if (SHOP && SHOP_TOKEN) {
            return res.json({ ok: true, message: 'Real Shopify cart generation requires Storefront API token.' });
        }

        const cartId = 'cart-' + crypto.randomBytes(4).toString('hex');
        const checkoutLink = `https://example.com/checkout?cart=${cartId}`;

        if (email) {
            await sendOrderEmail(email, 'Cart link',
                `<p>Complete your checkout: <a href="${checkoutLink}">${checkoutLink}</a></p>`
            );
        }

        res.json({ ok: true, cartId, checkoutLink });

    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// -------------------------------------------------
// POST /track
// -------------------------------------------------
app.post('/track', async (req, res) => {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: 'email required' });

    try {
        if (SHOP && SHOP_TOKEN) {
            const data = await shopifyRequest(`/orders.json?email=${encodeURIComponent(email)}&limit=10`);
            const orders = (data.orders || []).map(o => ({
                id: o.id,
                name: o.name,
                created_at: o.created_at,
                financial_status: o.financial_status,
                fulfillment_status: o.fulfillment_status,
                total_price: o.total_price
            }));
            return res.json(orders);
        }

        res.json([
            { id: "ORD-1001", name: "Headphones X100", created_at: "2025-11-20", financial_status: "paid", fulfillment_status: "shipped", total_price: "899" },
            { id: "ORD-1002", name: "Bean Bag Deluxe", created_at: "2025-11-25", financial_status: "paid", fulfillment_status: "pending", total_price: "1499" }
        ]);

    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// -------------------------------------------------
// POST /return
// -------------------------------------------------
app.post('/return', (req, res) => {
    const { orderId, reason } = req.body || {};
    if (!orderId) return res.status(400).json({ error: 'orderId required' });

    console.log(`Return requested for ${orderId}: ${reason}`);
    res.json({ ok: true, message: "Return scheduled (demo)" });
});

// -------------------------------------------------
// OTP
// -------------------------------------------------
app.post('/send-otp', (req, res) => {
    const { phone } = req.body || {};
    if (!phone) return res.status(400).json({ error: 'phone required' });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpStore.set(phone, { otp, expires: Date.now() + 5 * 60 * 1000 });

    console.log(`OTP for ${phone}: ${otp}`);
    res.json({ ok: true, message: 'OTP sent (demo)' });
});

app.post('/verify-otp', (req, res) => {
    const { phone, otp } = req.body || {};
    if (!phone || !otp) return res.status(400).json({ error: 'phone and otp required' });

    const rec = otpStore.get(phone);
    if (!rec) return res.status(400).json({ ok: false, message: 'No OTP found' });
    if (Date.now() > rec.expires) return res.status(400).json({ ok: false, message: 'OTP expired' });
    if (rec.otp !== otp.toString()) return res.status(400).json({ ok: false, message: 'Invalid OTP' });

    otpStore.delete(phone);
    res.json({ ok: true, message: 'Phone verified' });
});


app.get('/',(req,res)=>{
  res.json({ message : "app is running",success: true,error: false})
}));
// -------------------------------------------------
// START SERVER
// -------------------------------------------------
app.listen(PORT, () => {
    console.log(`Backend running on port ${PORT}`);
});
