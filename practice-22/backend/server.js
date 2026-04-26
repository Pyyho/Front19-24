const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;
const INSTANCE_ID = process.env.INSTANCE_ID || "unknown";

app.use(express.json());

// Логирование всех запросов
app.use((req, res, next) => {
    console.log(`[${INSTANCE_ID}] ${req.method} ${req.url} - ${new Date().toISOString()}`);
    next();
});

// Основной эндпоинт
app.get("/", (req, res) => {
    res.json({
        message: "Response from backend server",
        instance: INSTANCE_ID,
        port: PORT,
        timestamp: new Date().toISOString()
    });
});

// Health check эндпоинт
app.get("/health", (req, res) => {
    res.json({
        status: "healthy",
        instance: INSTANCE_ID,
        timestamp: new Date().toISOString()
    });
});

// Эндпоинт с задержкой для тестирования
app.get("/delay/:ms", async (req, res) => {
    const delay = parseInt(req.params.ms) || 1000;
    await new Promise(resolve => setTimeout(resolve, delay));
    res.json({
        message: `Delayed response after ${delay}ms`,
        instance: INSTANCE_ID,
        delay
    });
});

// Эндпоинт для имитации ошибки
app.get("/error", (req, res) => {
    res.status(500).json({
        error: "Internal server error",
        instance: INSTANCE_ID
    });
});

app.listen(PORT, () => {
    console.log(`[${INSTANCE_ID}] Server started on port ${PORT}`);
});