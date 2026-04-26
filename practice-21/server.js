const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json());

const PORT = 3000;

// Секреты подписи
const ACCESS_SECRET = "access_secret";
const REFRESH_SECRET = "refresh_secret";

// Время жизни токенов
const ACCESS_EXPIRES_IN = "15m";
const REFRESH_EXPIRES_IN = "7d";

// Время хранения кэша
const USERS_CACHE_TTL = 60;      // 1 минута
const PRODUCTS_CACHE_TTL = 600;  // 10 минут

// ============ ИМИТАЦИЯ REDIS (для работы без Docker) ============
// Это временное решение для тестирования кэширования
class MockRedis {
    constructor() {
        this.cache = new Map();
        console.log('⚠️  Используется имитация Redis (данные хранятся в памяти)');
        console.log('💡 Для production используйте настоящий Redis');
    }

    async get(key) {
        const item = this.cache.get(key);
        if (!item) return null;
        
        // Проверяем TTL
        if (item.expiry && Date.now() > item.expiry) {
            this.cache.delete(key);
            return null;
        }
        
        return item.value;
    }

    async set(key, value, options) {
        const expiry = options?.EX ? Date.now() + (options.EX * 1000) : null;
        this.cache.set(key, { value, expiry });
        return 'OK';
    }

    async del(key) {
        return this.cache.delete(key);
    }

    async connect() {
        console.log('Mock Redis connected');
        return this;
    }
}

// Пытаемся подключиться к реальному Redis, если нет - используем mock
let redisClient;
try {
    const { createClient } = require("redis");
    const client = createClient({ url: 'redis://localhost:6379' });
    client.on('error', (err) => {
        console.log('Redis не доступен, используем имитацию');
        redisClient = new MockRedis();
    });
    await client.connect();
    redisClient = client;
    console.log('✅ Подключено к реальному Redis');
} catch (err) {
    redisClient = new MockRedis();
}
// ================================================================

// --- Хранилище данных (в памяти) ---
let users = [
    {
        id: "1",
        username: "admin",
        passwordHash: "$2b$10$Y2UuQvK7hXqZk9L9qVpXeOeT5xXxXxXxXxXxXxXxXxXxXxXx", // password: admin123
        role: "admin",
        blocked: false
    }
];

let products = [
    { id: "1", name: "Ноутбук", price: 1500, stock: 10 },
    { id: "2", name: "Мышь", price: 25, stock: 100 },
    { id: "3", name: "Клавиатура", price: 75, stock: 50 }
];

const refreshTokens = new Set();

// --- Вспомогательные функции ---
function generateAccessToken(user) {
    return jwt.sign(
        { sub: user.id, username: user.username, role: user.role },
        ACCESS_SECRET,
        { expiresIn: ACCESS_EXPIRES_IN }
    );
}

function generateRefreshToken(user) {
    return jwt.sign(
        { sub: user.id, username: user.username, role: user.role },
        REFRESH_SECRET,
        { expiresIn: REFRESH_EXPIRES_IN }
    );
}

// --- Middleware аутентификации ---
function authMiddleware(req, res, next) {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    
    if (scheme !== "Bearer" || !token) {
        return res.status(401).json({
            error: "Missing or invalid Authorization header",
        });
    }
    
    try {
        const payload = jwt.verify(token, ACCESS_SECRET);
        const user = users.find((u) => u.id === payload.sub);
        
        if (!user || user.blocked) {
            return res.status(401).json({
                error: "User not found or blocked",
            });
        }
        
        req.user = payload;
        next();
    } catch (err) {
        return res.status(401).json({
            error: "Invalid or expired token",
        });
    }
}

// --- Middleware ролей ---
function roleMiddleware(allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                error: "Forbidden",
            });
        }
        next();
    };
}

// --- Middleware чтения из кэша ---
function cacheMiddleware(keyBuilder, ttl) {
    return async (req, res, next) => {
        try {
            const key = keyBuilder(req);
            const cachedData = await redisClient.get(key);
            
            if (cachedData) {
                console.log(`✅ Cache HIT for key: ${key}`);
                return res.json({
                    source: "cache",
                    data: JSON.parse(cachedData)
                });
            }
            
            console.log(`❌ Cache MISS for key: ${key}`);
            req.cacheKey = key;
            req.cacheTTL = ttl;
            next();
        } catch (err) {
            console.error("Cache read error:", err);
            next();
        }
    };
}

// --- Сохранение ответа в кэш ---
async function saveToCache(key, data, ttl) {
    try {
        await redisClient.set(key, JSON.stringify(data), { EX: ttl });
        console.log(`💾 Saved to cache: ${key} (TTL: ${ttl}s)`);
    } catch (err) {
        console.error("Cache save error:", err);
    }
}

// --- Удаление кэша пользователей ---
async function invalidateUsersCache(userId = null) {
    try {
        await redisClient.del("users:all");
        if (userId) {
            await redisClient.del(`users:${userId}`);
        }
        console.log(`🗑️ Users cache invalidated (userId: ${userId || 'all'})`);
    } catch (err) {
        console.error("Users cache invalidate error:", err);
    }
}

// --- Удаление кэша товаров ---
async function invalidateProductsCache(productId = null) {
    try {
        await redisClient.del("products:all");
        if (productId) {
            await redisClient.del(`products:${productId}`);
        }
        console.log(`🗑️ Products cache invalidated (productId: ${productId || 'all'})`);
    } catch (err) {
        console.error("Products cache invalidate error:", err);
    }
}

// ==================== AUTH ENDPOINTS ====================

// Регистрация
app.post("/api/auth/register", async (req, res) => {
    const { username, password, role } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: "username and password are required" });
    }

    const exists = users.some(u => u.username === username);
    if (exists) {
        return res.status(409).json({ error: "username already exists" });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = {
        id: String(users.length + 1),
        username,
        passwordHash,
        role: role || "user",
        blocked: false
    };

    users.push(user);
    await invalidateUsersCache();

    res.status(201).json({
        id: user.id,
        username: user.username,
        role: user.role,
        blocked: user.blocked
    });
});

// Вход
app.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: "username and password are required" });
    }

    const user = users.find(u => u.username === username);
    if (!user || user.blocked) {
        return res.status(401).json({ error: "Invalid credentials or user is blocked" });
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
        return res.status(401).json({ error: "Invalid credentials" });
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);
    refreshTokens.add(refreshToken);

    res.json({ accessToken, refreshToken });
});

// Обновление токенов
app.post("/api/auth/refresh", (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
        return res.status(400).json({ error: "refreshToken is required" });
    }

    if (!refreshTokens.has(refreshToken)) {
        return res.status(401).json({ error: "Invalid refresh token" });
    }

    try {
        const payload = jwt.verify(refreshToken, REFRESH_SECRET);
        const user = users.find(u => u.id === payload.sub);

        if (!user || user.blocked) {
            return res.status(401).json({ error: "User not found or blocked" });
        }

        refreshTokens.delete(refreshToken);
        const newAccessToken = generateAccessToken(user);
        const newRefreshToken = generateRefreshToken(user);
        refreshTokens.add(newRefreshToken);

        res.json({
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
        });
    } catch (err) {
        return res.status(401).json({ error: "Invalid or expired refresh token" });
    }
});

// Получение информации о текущем пользователе
app.get("/api/auth/me", authMiddleware, roleMiddleware(["user", "seller", "admin"]), (req, res) => {
    const user = users.find(u => u.id === req.user.sub);
    res.json({
        id: user.id,
        username: user.username,
        role: user.role,
        blocked: user.blocked
    });
});

// Выход
app.post("/api/auth/logout", (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
        refreshTokens.delete(refreshToken);
    }
    res.json({ message: "Logged out successfully" });
});

// ==================== USERS ENDPOINTS ====================

// Получить список пользователей (кэш 1 минута)
app.get(
    "/api/users",
    authMiddleware,
    roleMiddleware(["admin"]),
    cacheMiddleware(() => "users:all", USERS_CACHE_TTL),
    async (req, res) => {
        const data = users.map(u => ({
            id: u.id,
            username: u.username,
            role: u.role,
            blocked: u.blocked
        }));
        
        await saveToCache(req.cacheKey, data, req.cacheTTL);
        res.json({
            source: "server",
            data
        });
    }
);

// Получить пользователя по id (кэш 1 минута)
app.get(
    "/api/users/:id",
    authMiddleware,
    roleMiddleware(["admin"]),
    cacheMiddleware((req) => `users:${req.params.id}`, USERS_CACHE_TTL),
    async (req, res) => {
        const user = users.find(u => u.id === req.params.id);

        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }

        const data = {
            id: user.id,
            username: user.username,
            role: user.role,
            blocked: user.blocked
        };

        await saveToCache(req.cacheKey, data, req.cacheTTL);
        res.json({
            source: "server",
            data
        });
    }
);

// Обновить пользователя
app.put("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), async (req, res) => {
    const { username, role, blocked } = req.body;
    const user = users.find(u => u.id === req.params.id);
    
    if (!user) {
        return res.status(404).json({ error: "User not found" });
    }
    
    if (username !== undefined) user.username = username;
    if (role !== undefined) user.role = role;
    if (blocked !== undefined) user.blocked = blocked;
    
    await invalidateUsersCache(user.id);
    
    res.json({
        id: user.id,
        username: user.username,
        role: user.role,
        blocked: user.blocked
    });
});

// Заблокировать пользователя
app.delete("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), async (req, res) => {
    const user = users.find(u => u.id === req.params.id);
    
    if (!user) {
        return res.status(404).json({ error: "User not found" });
    }
    
    user.blocked = true;
    await invalidateUsersCache(user.id);
    
    res.json({
        message: "User blocked",
        id: user.id
    });
});

// ==================== PRODUCTS ENDPOINTS ====================

// Получить список товаров (кэш 10 минут)
app.get(
    "/api/products",
    authMiddleware,
    roleMiddleware(["user", "seller", "admin"]),
    cacheMiddleware(() => "products:all", PRODUCTS_CACHE_TTL),
    async (req, res) => {
        await saveToCache(req.cacheKey, products, req.cacheTTL);
        res.json({
            source: "server",
            data: products
        });
    }
);

// Получить товар по id (кэш 10 минут)
app.get(
    "/api/products/:id",
    authMiddleware,
    roleMiddleware(["user", "seller", "admin"]),
    cacheMiddleware((req) => `products:${req.params.id}`, PRODUCTS_CACHE_TTL),
    async (req, res) => {
        const product = products.find(p => p.id === req.params.id);
        
        if (!product) {
            return res.status(404).json({ error: "Product not found" });
        }
        
        await saveToCache(req.cacheKey, product, req.cacheTTL);
        res.json({
            source: "server",
            data: product
        });
    }
);

// Создать товар
app.post("/api/products", authMiddleware, roleMiddleware(["seller", "admin"]), async (req, res) => {
    const { name, price, stock } = req.body;
    
    if (!name || price === undefined) {
        return res.status(400).json({ error: "name and price are required" });
    }
    
    const newProduct = {
        id: String(products.length + 1),
        name,
        price,
        stock: stock || 0
    };
    
    products.push(newProduct);
    await invalidateProductsCache();
    
    res.status(201).json(newProduct);
});

// Обновить товар
app.put("/api/products/:id", authMiddleware, roleMiddleware(["seller", "admin"]), async (req, res) => {
    const { name, price, stock } = req.body;
    const product = products.find(p => p.id === req.params.id);
    
    if (!product) {
        return res.status(404).json({ error: "Product not found" });
    }
    
    if (name !== undefined) product.name = name;
    if (price !== undefined) product.price = price;
    if (stock !== undefined) product.stock = stock;
    
    await invalidateProductsCache(product.id);
    
    res.json(product);
});

// Удалить товар
app.delete("/api/products/:id", authMiddleware, roleMiddleware(["admin"]), async (req, res) => {
    const index = products.findIndex(p => p.id === req.params.id);
    
    if (index === -1) {
        return res.status(404).json({ error: "Product not found" });
    }
    
    products.splice(index, 1);
    await invalidateProductsCache(req.params.id);
    
    res.json({ message: "Product deleted", id: req.params.id });
});

// ==================== ЗАПУСК СЕРВЕРА ====================
app.listen(PORT, async () => {
    // Создаем тестового пользователя, если его нет
    const adminExists = users.find(u => u.username === "admin");
    if (adminExists && adminExists.passwordHash === "$2b$10$Y2UuQvK7hXqZk9L9qVpXeOeT5xXxXxXxXxXxXxXxXxXxXxXx") {
        // Создаем реальный хеш для admin/admin123
        const realHash = await bcrypt.hash("admin123", 10);
        adminExists.passwordHash = realHash;
    }
    
    console.log(`\n🚀 Сервер запущен на http://localhost:${PORT}`);
    console.log('\n📋 Доступные маршруты:');
    console.log('\n🔐 AUTH:');
    console.log('   POST   /api/auth/register');
    console.log('   POST   /api/auth/login');
    console.log('   POST   /api/auth/refresh');
    console.log('   GET    /api/auth/me');
    console.log('   POST   /api/auth/logout');
    console.log('\n👥 USERS (кэш 1 мин, только admin):');
    console.log('   GET    /api/users');
    console.log('   GET    /api/users/:id');
    console.log('   PUT    /api/users/:id');
    console.log('   DELETE /api/users/:id');
    console.log('\n📦 PRODUCTS (кэш 10 мин):');
    console.log('   GET    /api/products');
    console.log('   GET    /api/products/:id');
    console.log('   POST   /api/products (seller/admin)');
    console.log('   PUT    /api/products/:id (seller/admin)');
    console.log('   DELETE /api/products/:id (admin only)');
    console.log('\n🔑 Тестовые учетные данные:');
    console.log('   Admin:   admin / admin123');
    console.log('\n💡 Кэш работает даже без Redis! (используется имитация)\n');
});